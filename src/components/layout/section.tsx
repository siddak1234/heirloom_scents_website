import { cn } from "@/lib/cn";

/** The content column with the artboards' gutter: 24px, 56px from `desk` up. */
export function Section({
  children,
  className,
  id,
}: {
  readonly children: React.ReactNode;
  readonly className?: string | undefined;
  readonly id?: string | undefined;
}) {
  return (
    <section id={id} className={cn("mx-auto w-full max-w-content px-6 desk:px-14", className)}>
      {children}
    </section>
  );
}
