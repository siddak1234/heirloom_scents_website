import { cn } from "@/lib/cn";

/**
 * The serif title over a form: booking's "Reserve your consultation." and the
 * order page's "Order a bottle.". Booking's is an h2 under the aside's h1; on
 * /order it is the page's h1.
 */
export function FormHeading({
  as: As = "h2",
  className,
  ...props
}: React.ComponentPropsWithoutRef<"h2"> & { readonly as?: "h1" | "h2" }) {
  return (
    <As
      className={cn(
        "font-heading text-heading-md leading-[1.06] font-normal desk:text-title-xl",
        className,
      )}
      {...props}
    />
  );
}
