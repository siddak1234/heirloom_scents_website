"use client";

import { useEffect, useEffectEvent, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import { ButtonAnchor, Select } from "@/components/primitives";
import { ORDER_COPY } from "@/content/order";
import { cn } from "@/lib/cn";
import { maxAddable } from "../lib/parcel";
import type { CartActionState, CartView, CartViewLine } from "../schema";

/** A cart line's quantity menu stops here even when the parcel would allow more. */
const MAX_LINE_QUANTITY = 12;

/** The controls focus can go back to on close. */
const CONTROL = ":is(a[href], button, input, select, textarea)";

/**
 * The cart, sliding in from the right.
 *
 * With JavaScript it is a modal dialog: focus moves in and is trapped, Escape
 * closes it, focus goes back where it came from, and the page behind is inert
 * and does not scroll. Closed, it sits off-screen and `inert`, so nothing in it
 * can be focused or read. Without JavaScript the Cart link targets #cart and CSS
 * slides the same panel in, so ordering still works before the page has
 * hydrated.
 *
 * Once hydrated, the panel's visibility never changes — only its position.
 * WebKit leaves content inserted in the same render that makes an ancestor
 * visible computed as hidden, which hid the cart's lines after an add.
 *
 * Quantity changes need the explicit Update button — changing a menu never
 * submits on its own, so stepping through it with the keyboard does not send
 * a request per step.
 */
export function CartDrawer({
  open,
  enhanced,
  onClose,
  cart,
  cartError,
  action,
  result,
  fallbackFocus,
}: {
  readonly open: boolean;
  /** True once the page has hydrated: the dialog behaviour replaces the #cart fallback. */
  readonly enhanced: boolean;
  readonly onClose: () => void;
  readonly cart: CartView | null;
  readonly cartError: boolean;
  readonly action: (formData: FormData) => void;
  /** What the cart reports: the add that opened it, or the last update or remove made in it. */
  readonly result: CartActionState;
  /** Where focus goes on close when the element that opened the drawer is gone. */
  readonly fallbackFocus: React.RefObject<HTMLElement | null>;
}) {
  const panel = useRef<HTMLElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const headingId = useId();
  // The latest onClose, without making the dialog's set-up re-run (and steal
  // focus) whenever the parent re-renders.
  const closeOnEscape = useEffectEvent(() => {
    onClose();
  });

  useEffect(() => {
    if (!open) return;
    // Kept here: the ref is already detached when the cleanup runs on unmount.
    const dialog = panel.current;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Opened from the keyboard: its focus is then brought back into view on
    // close. A press leaves the page where it is — Chrome focuses a pressed
    // button without showing it, and Safari focuses no button at all.
    const fromKeyboard = opener.current?.matches(":focus-visible") === true;
    const fallback = fallbackFocus.current;
    // As a native modal does: nothing behind the cart can take focus. The trap
    // below alone is not enough in Safari, whose Tab skips links and so never
    // reaches the first or last control it watches.
    const restoreOutside = dialog ? inertOutside(dialog, overlay.current) : null;
    heading.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeOnEscape();
        return;
      }
      if (event.key !== "Tab") return;
      // Only what Tab can actually reach: the heading takes focus on open but
      // is not in the tab order, so it can't be the first stop.
      const tabbable = panel.current?.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled]), select:not([disabled])",
      );
      const first = tabbable?.[0];
      const last = tabbable?.[tabbable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = panel.current?.contains(active) ?? false;
      if (event.shiftKey && (active === first || active === heading.current || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      // First, so the element focus returns to can take it.
      restoreOutside?.();
      // Back to what opened the cart, if it still can take focus: a control
      // still on the page, not disabled since (a full parcel disables Add to
      // cart), and not inside the cart, which is inert again by now. Otherwise,
      // and if focusing fails, the Cart link.
      const from = opener.current;
      const usable =
        from !== null &&
        from.matches(CONTROL) &&
        from.isConnected &&
        !dialog?.contains(from) &&
        !from.matches(":disabled");
      const back = usable ? from : fallback;
      // After a press, focus goes back without scrolling, even to the Cart
      // link far up the page: the buyer stays where they were in the list.
      const options = { preventScroll: !fromKeyboard };
      back?.focus(options);
      if (document.activeElement !== back) fallback?.focus(options);
    };
  }, [open, fallbackFocus]);

  // Removing a line takes its focused Remove button with it, and the browser
  // drops focus to the page. While the cart is open, bring it back inside.
  useEffect(() => {
    if (open && document.activeElement === document.body) heading.current?.focus();
  }, [open, cart]);

  // On a short screen the answer sticks over the top of the scrolling panel.
  // Its height, as the panel's scroll padding there, keeps whatever takes
  // focus from scrolling in underneath it.
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const box = panel.current;
    const line = status.current;
    if (!box || !line || typeof ResizeObserver === "undefined") return;
    const publish = () => {
      box.style.setProperty(
        "--cart-status-h",
        `${String(Math.ceil(line.getBoundingClientRect().height))}px`,
      );
      // An answer that appears or grows over the control that still has
      // focus — the Update it answers — moves that control back into view.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== heading.current && box.contains(active)) {
        active.scrollIntoView({ block: "nearest" });
      }
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(line);
    return () => {
      observer.disconnect();
    };
  }, []);

  const lines = cart?.lines ?? [];
  const hasLines = !cartError && lines.length > 0;

  return (
    <>
      <div
        ref={overlay}
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-150 bg-veil-deep/55 transition-opacity duration-350 ease-brand",
          open ? "opacity-100" : "pointer-events-none opacity-0",
          !enhanced && "hidden",
        )}
      />
      <section
        id="cart"
        ref={panel}
        aria-labelledby={headingId}
        {...(open
          ? {
              role: "dialog",
              "aria-modal": true,
              // The status line can't announce itself as the cart opens — it
              // leaves `inert` in the same render its words arrive in — so the
              // dialog names it as its description, read as focus moves in.
              ...(result.message ? { "aria-describedby": "cart-status" } : {}),
            }
          : {})}
        inert={enhanced && !open}
        className={cn(
          "fixed inset-y-0 right-0 z-160 flex w-full max-w-[440px] flex-col border-l border-divider bg-bg shadow-lg",
          // On a short screen the whole panel scrolls (globals.css, `short`),
          // and focus stops clear of the answer stuck at its top: measured
          // once the page has hydrated, room for four lines until then.
          "short:overflow-y-auto",
          result.message
            ? "short:scroll-pt-[var(--cart-status-h,8rem)]"
            : "short:scroll-pt-(--cart-status-h)",
          // The #cart fallback opens instantly; the slide is for the hydrated page.
          // Closed, it waits 2.5rem past the edge, clear of its own 32px shadow —
          // before hydration too, so hydrating moves nothing into view.
          enhanced
            ? cn(
                "transition-transform duration-350 ease-brand",
                open ? "translate-x-0" : "translate-x-[calc(100%+2.5rem)]",
              )
            : "invisible translate-x-[calc(100%+2.5rem)] target:visible target:translate-x-0",
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-divider px-6 py-5">
          <h2
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className="font-heading text-heading-sm leading-none font-normal focus:outline-none"
          >
            {ORDER_COPY.cartHeading}
            {cart && !cartError ? (
              <span className="tnum ml-2 text-body text-ink/65">
                ({String(cart.totalQuantity)})
              </span>
            ) : null}
          </h2>
          {/* A link, so it also closes the drawer opened by #cart without JavaScript. */}
          <a
            href="#order"
            onClick={(event) => {
              event.preventDefault();
              onClose();
            }}
            aria-label={ORDER_COPY.closeCart}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-divider text-body-lg text-ink no-underline hover:border-accent hover:text-accent-700"
          >
            <span aria-hidden="true">✕</span>
          </a>
        </div>

        {/*
          Present from the first paint, so each update or remove is announced;
          keyed by the result, so a repeat of the same words is announced too.
          Above the list rather than in it, so a long list scrolled to its end
          never hides the answer to a change made there.
        */}
        <p
          ref={status}
          id="cart-status"
          role="status"
          className={cn(
            "px-6 text-body",
            // Where the whole panel scrolls, it stays in view over the lines.
            result.message
              ? "pt-5 short:sticky short:top-0 short:z-1 short:border-b short:border-divider short:bg-bg short:pb-4"
              : "",
            result.status === "error" || result.status === "unavailable"
              ? "text-accent-800"
              : "text-ink/78",
          )}
        >
          <span key={result.at}>{result.message}</span>
        </p>

        <div className="flex-1 overflow-y-auto px-6 short:flex-none short:overflow-visible">
          {cartError ? (
            <p role="alert" className="py-6 text-body text-accent-800">
              {ORDER_COPY.cartLoadError}
            </p>
          ) : hasLines ? (
            <ul>
              {lines.map((line) => (
                <CartLine
                  // By variant alone: a new quantity must not remount the line
                  // and take the focused Update button with it.
                  key={line.variantId}
                  line={line}
                  room={cart ? maxAddable(cart.volumeMl, line.bottleMl) : 0}
                  action={action}
                />
              ))}
            </ul>
          ) : (
            <p className="py-6 text-body text-ink/70">{ORDER_COPY.cartEmpty}</p>
          )}
        </div>

        {hasLines && cart ? (
          <div className="border-t border-divider px-6 pt-5 pb-7">
            <p className="flex items-baseline justify-between text-body-md">
              <span>{ORDER_COPY.subtotal}</span>
              <span className="tnum font-heading text-heading-xs">{cart.subtotal}</span>
            </p>
            <p className="mt-1.5 text-caption text-ink/65">{ORDER_COPY.subtotalNote}</p>
            <ButtonAnchor
              href="/order/checkout"
              variant="primary"
              size="md"
              className="mt-5 w-full"
            >
              {ORDER_COPY.checkout}
            </ButtonAnchor>
          </div>
        ) : null}
      </section>
    </>
  );
}

function CartLine({
  line,
  room,
  action,
}: {
  readonly line: CartViewLine;
  /** More bottles of this size the parcel can still take. */
  readonly room: number;
  readonly action: (formData: FormData) => void;
}) {
  const quantityId = useId();
  const most = Math.max(line.quantity, Math.min(line.quantity + room, MAX_LINE_QUANTITY));
  const label = line.sizeLabel ? `${line.name} · ${line.sizeLabel}` : line.name;
  // With the size, so two sizes of one scent get controls that can be told apart.
  const spoken = line.sizeLabel ? `${line.name}, ${line.sizeLabel}` : line.name;

  return (
    <li className="border-b border-divider py-5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-body-md text-ink">{label}</p>
        <p className="tnum text-body-md text-ink">{line.lineTotal}</p>
      </div>
      <p className="tnum mt-1 text-caption text-ink/65">{`${line.unitPrice} each`}</p>
      <div className="mt-3.5 flex flex-wrap items-end gap-x-4 gap-y-3">
        <form action={action} className="flex items-end gap-2.5">
          <input type="hidden" name="intent" value="update" />
          <input type="hidden" name="variantId" value={line.variantId} />
          <div className="flex flex-col gap-[7px]">
            <label htmlFor={quantityId} className="text-caption-sm tracking-field text-ink/70">
              {ORDER_COPY.quantityLabel}
              <span className="sr-only">{`, ${spoken}`}</span>
            </label>
            <Select
              // A new quantity from Shopify resets the menu to it.
              key={String(line.quantity)}
              id={quantityId}
              name="quantity"
              defaultValue={String(line.quantity)}
              className="w-20"
            >
              {Array.from({ length: most }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>
          <LineButton label={ORDER_COPY.update} name={spoken} />
        </form>
        <form action={action}>
          <input type="hidden" name="intent" value="remove" />
          <input type="hidden" name="variantId" value={line.variantId} />
          <LineButton label={ORDER_COPY.remove} name={spoken} />
        </form>
      </div>
    </li>
  );
}

/**
 * Makes everything outside `inside` inert, except `keep`, and returns the undo.
 * Walks from `inside` up to <body>, marking each ancestor's other children.
 * Anything already inert is left alone, and left inert by the undo.
 */
function inertOutside(inside: HTMLElement, keep: Element | null): () => void {
  const marked: HTMLElement[] = [];
  for (let node: Element = inside; node !== document.body;) {
    const parent = node.parentElement;
    if (!parent) break;
    for (const sibling of parent.children) {
      if (sibling === node || sibling === keep) continue;
      if (sibling instanceof HTMLElement && !sibling.inert) {
        sibling.inert = true;
        marked.push(sibling);
      }
    }
    node = parent;
  }
  return () => {
    for (const element of marked) element.inert = false;
  };
}

/**
 * Stays focusable while its form is pending — `disabled` would drop focus to
 * the page — and ignores repeat presses instead.
 */
function LineButton({ label, name }: { readonly label: string; readonly name: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-disabled={pending}
      aria-label={`${label} ${name}`}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
      className="min-h-9 cursor-pointer border-0 bg-transparent px-1 py-2 text-label-lg tracking-button text-accent-700 uppercase underline underline-offset-4 hover:text-accent-800 aria-disabled:cursor-wait aria-disabled:opacity-60"
    >
      {label}
    </button>
  );
}
