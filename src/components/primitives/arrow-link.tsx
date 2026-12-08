import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/**
 * The underlined "About Us →" pattern: the home story block, the first
 * experience step, the event cards, the booking page's Instagram fallback,
 * the booking confirmation (which drops the arrow), and /order's retry and
 * Instagram links when it can't take orders.
 */
const arrowLinkVariants = cva(
  [
    "inline-block border-b border-accent text-accent-700 uppercase no-underline hover:text-accent-800",
    "transition-colors duration-300 ease-brand",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  ],
  {
    variants: {
      size: {
        md: "pb-[7px] text-label-xl tracking-button",
        sm: "pb-1.5 text-label-lg tracking-button",
      },
    },
    defaultVariants: { size: "md" },
  },
);

type ArrowLinkProps = React.ComponentPropsWithoutRef<typeof Link> &
  VariantProps<typeof arrowLinkVariants> & { readonly showArrow?: boolean };

export function ArrowLink({
  className,
  size,
  showArrow = true,
  children,
  ...props
}: ArrowLinkProps) {
  return (
    <Link className={cn(arrowLinkVariants({ size }), className)} {...props}>
      {children}
      {showArrow ? <span aria-hidden="true">{"  →"}</span> : null}
    </Link>
  );
}
