import type { Metadata } from "next";
import { Section, SiteFooterSplit } from "@/components/layout";
import { FOOTER_ORDER } from "@/content/navigation";
import { ORDER_COPY } from "@/content/order";
import { OrderUnavailable } from "@/features/order/components/order-unavailable";
import { OrderView } from "@/features/order/components/order-view";
import { isShopConfigured, shopConfigProblem } from "@/features/order/lib/config";
import { buyerIp, readCartId } from "@/features/order/lib/session";
import { getCart, getCatalog } from "@/features/order/lib/shopify-api";
import { redact, toCartView } from "@/features/order/lib/storefront";
import { checkoutNoticeSchema, type CartView, type CheckoutNotice } from "@/features/order/schema";

export function generateMetadata(): Metadata {
  return {
    title: ORDER_COPY.metaTitle,
    description: ORDER_COPY.metaDescription,
    // Kept out of search results until the shop can take an order.
    ...(isShopConfigured() ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function OrderPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Request-time reads come first. They make this page render per request,
  // before any call to Shopify — so a build never calls Shopify, and an
  // error panel is never cached as the page.
  const [params, cartId] = await Promise.all([searchParams, readCartId()]);
  const notice = checkoutNoticeSchema.safeParse(params.checkout).data ?? null;

  return (
    <>
      <Section
        id="order"
        className="grid gap-12 pt-14 pb-24 desk:grid-cols-[1.08fr_1fr] desk:gap-16 desk:pt-20"
      >
        <OrderContent cartId={cartId} notice={notice} />
      </Section>
      <SiteFooterSplit links={FOOTER_ORDER} />
    </>
  );
}

async function OrderContent({
  cartId,
  notice,
}: {
  readonly cartId: string | null;
  readonly notice: CheckoutNotice | null;
}) {
  const problem = shopConfigProblem();
  if (problem) {
    // Unset is the normal state before launch, so only a bad paste is logged.
    if (problem.kind === "malformed") console.warn(`[order] ${problem.message}`);
    return <OrderUnavailable kind="opening" />;
  }

  let catalog;
  try {
    catalog = await getCatalog();
  } catch {
    // Logged where it failed, in shopify-api.ts.
    return <OrderUnavailable kind="loadError" />;
  }
  if (catalog.items.length === 0) return <OrderUnavailable kind="empty" />;

  // A cart that can't be read never takes the bottles down with it.
  let cart: CartView | null = null;
  let cartError = false;
  if (cartId) {
    try {
      cart = toCartView(await getCart(cartId, await buyerIp()));
    } catch (error) {
      cartError = true;
      console.error(
        `[order] Cart read failed: ${redact(error instanceof Error ? error.message : String(error))}`,
      );
    }
  }

  return <OrderView catalog={catalog} cart={cart} cartError={cartError} notice={notice} />;
}
