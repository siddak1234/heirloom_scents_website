import { ArrowLink } from "@/components/primitives";
import { GENERIC_PICTURE, ORDER_COPY } from "@/content/order";
import { INSTAGRAM_URL } from "@/content/site";
import { OrderIntro } from "./order-intro";
import { OrderPicture } from "./order-picture";

/**
 * /order when nothing can be bought: before the shop is connected ("Opening
 * soon"), when Shopify can't be reached, or when nothing is published. Each
 * gives a route that works — Instagram — rather than a form that can't.
 */
export function OrderUnavailable({ kind }: { readonly kind: "opening" | "loadError" | "empty" }) {
  const copy = ORDER_COPY[kind];
  return (
    <>
      <OrderPicture picture={GENERIC_PICTURE} alt={ORDER_COPY.genericPictureAlt} />
      <div>
        <OrderIntro withIntro={false} />
        <div className="mt-9 border border-divider px-8 py-10">
          <h2 className="font-heading text-heading-sm leading-[1.15] font-normal">
            {copy.heading}
          </h2>
          <p className="mt-3 max-w-[460px] text-body-md/[1.8] text-ink/78">{copy.body}</p>
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-4">
            {kind === "loadError" ? (
              <ArrowLink href="/order">{ORDER_COPY.loadError.retry}</ArrowLink>
            ) : null}
            <ArrowLink href={INSTAGRAM_URL}>{ORDER_COPY.instagram}</ArrowLink>
          </div>
        </div>
      </div>
    </>
  );
}
