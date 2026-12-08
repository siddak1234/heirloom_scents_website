import { Eyebrow, FormHeading } from "@/components/primitives";
import { ORDER_COPY } from "@/content/order";

/** The page's heading. The intro line is left off while ordering is closed. */
export function OrderIntro({ withIntro }: { readonly withIntro: boolean }) {
  return (
    <div>
      <Eyebrow>{ORDER_COPY.eyebrow}</Eyebrow>
      <FormHeading as="h1" className="mt-3.5">
        {ORDER_COPY.heading}
      </FormHeading>
      {withIntro ? (
        <p className="mt-5 max-w-[460px] text-body-md/[1.8] text-ink/78">{ORDER_COPY.intro}</p>
      ) : null}
    </div>
  );
}
