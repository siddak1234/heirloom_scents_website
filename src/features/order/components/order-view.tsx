"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { Button, ButtonAnchor, Select } from "@/components/primitives";
import { ORDER_COPY } from "@/content/order";
import { cn } from "@/lib/cn";
import { addToCart, changeCartLine } from "../actions";
import { maxAddable } from "../lib/parcel";
import {
  INITIAL_CART_ACTION,
  type CartView,
  type Catalog,
  type CatalogItem,
  type CheckoutNotice,
} from "../schema";
import { CartDrawer } from "./cart-drawer";
import { OrderIntro } from "./order-intro";
import { OrderPicture } from "./order-picture";

/** The quantity menu stops here even when the parcel would allow more. */
const MAX_PER_ADD = 12;

const noSubscription = () => () => undefined;

/**
 * False on the server and while hydrating, true after. Without JavaScript the
 * drawer must never render open — nothing could close it — so it opens on its
 * own only once the page is interactive.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

/**
 * The order page with the shop open: the bottle on the left, the scent and
 * quantity on the right, and the cart in a drawer.
 *
 * Every control is a native form posting to a Server Action, so the page
 * works before JavaScript loads and with it off. With JavaScript, choosing a
 * scent swaps the picture, and a successful add opens the cart.
 */
export function OrderView({
  catalog,
  cart,
  cartError,
  notice,
}: {
  readonly catalog: Catalog;
  readonly cart: CartView | null;
  readonly cartError: boolean;
  readonly notice: CheckoutNotice | null;
}) {
  const [added, addAction] = useActionState(addToCart, INITIAL_CART_ACTION);
  const [changed, changeAction] = useActionState(changeCartLine, INITIAL_CART_ACTION);

  const fallback = catalog.items.find((i) => i.available) ?? catalog.items[0];
  // Without JavaScript an add answers with a whole new page: keep its bottle
  // chosen there. With JavaScript this is read once, before any add.
  const [chosenId, setChosenId] = useState(added.variantId ?? fallback?.variantId ?? "");
  const chosen = catalog.items.find((i) => i.variantId === chosenId) ?? fallback;

  // Open after every successful add, until the buyer closes it again. Without
  // JavaScript the "Added …" message and the Cart link (#cart) do this job.
  const hydrated = useHydrated();
  // A cart opened through #cart before the page hydrated stays open after it.
  // Read once, on the client; `open` is false until hydration either way, so
  // the first client render still matches the server's.
  const [openedByHand, setOpenedByHand] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#cart",
  );
  // The newest answer the cart had shown when it was last closed.
  const [closedAt, setClosedAt] = useState(0);
  const open = hydrated && (openedByHand || (added.status === "added" && added.at > closedAt));
  const close = () => {
    setOpenedByHand(false);
    setClosedAt(Math.max(added.at, changed.at, closedAt));
    // Otherwise a reload, or the no-JavaScript fallback, would reopen it.
    if (window.location.hash === "#cart") {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  };
  const cartLink = useRef<HTMLAnchorElement>(null);

  // A scent chosen before the page hydrated is checked on the page, but React
  // never saw the choice — hydrating keeps the page's checked radio without
  // reporting it — so take it from there.
  const addForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const checked = addForm.current?.querySelector<HTMLInputElement>(
      'input[name="variantId"]:checked',
    );
    if (checked) setChosenId(checked.value);
  }, []);

  if (!chosen) return null;

  const cartMl = cart?.volumeMl ?? 0;
  const roomFor = (item: CatalogItem) => maxAddable(cartMl, item.volumeMl);
  // Until the page hydrates — and without JavaScript — choosing another scent
  // can't re-render the form. So when the chosen bottle no longer fits, the
  // form stays open for any bottle that still does; the server holds each add
  // to the parcel limit either way.
  const room =
    hydrated || roomFor(chosen) > 0
      ? roomFor(chosen)
      : Math.max(0, ...catalog.items.filter((i) => i.available).map(roomFor));
  const quantities = Math.min(room, MAX_PER_ADD);
  const anyAvailable = catalog.items.some((i) => i.available);
  // With more than one size on sale, a full 50 mL slot can still fit a 30 mL.
  const cartFull = !catalog.items.some((i) => i.available && roomFor(i) > 0);
  const count = cart && !cartError ? cart.totalQuantity : 0;
  // Checkout's "why you're back" note stays only until the buyer acts on it.
  const showNotice = notice !== null && added.at === 0 && changed.at === 0;
  // Only the latest answer is shown, so an older one never leaves an
  // out-of-date bottle count behind.
  const latest = added.at >= changed.at ? added : changed;
  // With JavaScript, the latest answer is shown in the cart while it is open —
  // an add that opens it included — and on the page while it is shut, unless
  // the cart already showed it before it was closed. Without JavaScript nothing
  // opens on its own: an add answers on the page, and a change inside the
  // cart it was made in.
  const inCart = hydrated ? open || latest.at <= closedAt : latest === changed;
  const pageResult = inCart ? null : latest;
  const cartResult = inCart ? latest : INITIAL_CART_ACTION;

  return (
    <>
      <OrderPicture
        picture={chosen.picture}
        photo={chosen.photo}
        alt={chosen.pictureAlt}
        caption={`${chosen.name} · ${chosen.sizeLabel}`}
      />

      <div>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <OrderIntro withIntro />
          <ButtonAnchor
            ref={cartLink}
            href="#cart"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={(event) => {
              event.preventDefault();
              setOpenedByHand(true);
            }}
            variant="accent"
            size="sm"
            className="tnum shrink-0"
          >
            {`${ORDER_COPY.cartButton} (${String(count)})`}
          </ButtonAnchor>
        </div>

        {showNotice ? (
          <p
            role="alert"
            className="mt-6 border-l-2 border-accent-800 pl-4 text-body text-accent-800"
          >
            {ORDER_COPY.notices[notice]}
          </p>
        ) : null}

        <form ref={addForm} action={addAction} className="mt-9">
          <fieldset className="border-0 p-0">
            <legend className="mb-[9px] text-caption-sm tracking-field text-ink/70">
              {catalog.showSize
                ? ORDER_COPY.scentLegend
                : `${ORDER_COPY.scentLegend} · ${chosen.sizeLabel}`}
            </legend>
            <div className="grid gap-2.5 desk:grid-cols-2">
              {catalog.items.map((item) => (
                <ScentChoice
                  key={item.variantId}
                  item={item}
                  showSize={catalog.showSize}
                  checked={item.variantId === chosen.variantId}
                  onChoose={() => {
                    setChosenId(item.variantId);
                  }}
                />
              ))}
            </div>
          </fieldset>

          <div className="mt-7 flex flex-wrap items-end gap-5">
            <div className="flex flex-col gap-[7px]">
              <label
                htmlFor="order-quantity"
                className="text-caption-sm tracking-field text-ink/70"
              >
                {ORDER_COPY.quantityLabel}
              </label>
              <Select
                id="order-quantity"
                name="quantity"
                // A change to the cart resets the menu to 1. Choosing another
                // scent keeps the quantity if it still fits (if not, the menu
                // falls to 1 by itself) — so does the choice hydrating picks up
                // from the page, along with a quantity picked before it.
                key={String(cartMl)}
                defaultValue="1"
                disabled={quantities === 0 || !chosen.available}
                className="w-24"
              >
                {Array.from({ length: Math.max(quantities, 1) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </div>
            <AddButton disabled={quantities === 0 || !anyAvailable || !chosen.available} />
          </div>

          {/* With nothing on sale there is no limit to explain: every scent says Sold out. */}
          {quantities === 0 && cart && anyAvailable ? (
            <p className="mt-4 text-caption text-ink/78">
              {cartFull ? ORDER_COPY.atLimit : ORDER_COPY.sizeFull}
            </p>
          ) : null}
        </form>

        {/*
          Present from the first paint, so every later message is announced;
          keyed by the result, so a repeat of the same words is announced too.
          The cart reports everything else inside it.
        */}
        <p
          id="order-status"
          role="status"
          className={cn(
            "mt-5 min-h-[1.55em] text-body",
            pageResult?.status === "error" || pageResult?.status === "unavailable"
              ? "text-accent-800"
              : "text-ink/78",
          )}
        >
          {pageResult ? <span key={pageResult.at}>{pageResult.message}</span> : null}
        </p>

        <p className="mt-6 max-w-[480px] border-t border-divider pt-5 text-caption/[1.8] text-ink/65">
          {ORDER_COPY.shippingNote}
        </p>
      </div>

      <CartDrawer
        open={open}
        enhanced={hydrated}
        onClose={close}
        cart={cart}
        cartError={cartError}
        action={changeAction}
        result={cartResult}
        fallbackFocus={cartLink}
      />
    </>
  );
}

function ScentChoice({
  item,
  showSize,
  checked,
  onChoose,
}: {
  readonly item: CatalogItem;
  readonly showSize: boolean;
  readonly checked: boolean;
  readonly onChoose: () => void;
}) {
  return (
    <label
      className={cn(
        "flex items-center justify-between gap-4 border px-4 py-3.5 transition-colors duration-300",
        "has-checked:border-accent has-checked:bg-accent/16",
        "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
        item.available
          ? "cursor-pointer border-divider hover:border-accent"
          : "cursor-not-allowed border-dashed border-divider",
      )}
    >
      <input
        type="radio"
        name="variantId"
        value={item.variantId}
        /*
          Uncontrolled, with its default following the choice. React resets an
          action's form after it succeeds, which returns each input to its
          default — so the default must be the scent on screen, or the next
          Add would send whichever scent was first.
        */
        defaultChecked={checked}
        onChange={onChoose}
        disabled={!item.available}
        className="sr-only"
      />
      <span className="flex flex-col">
        <span className={cn("text-body-md", item.available ? "text-ink" : "text-ink/65")}>
          {item.name}
        </span>
        {showSize ? (
          <span className="mt-0.5 text-caption text-ink/65">{item.sizeLabel}</span>
        ) : null}
      </span>
      <span className="tnum text-body whitespace-nowrap text-ink/78">
        {item.available ? item.price : ORDER_COPY.soldOut}
      </span>
    </label>
  );
}

/** Stays focusable while pending and ignores repeat presses, so one press adds once. */
function AddButton({ disabled }: { readonly disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="md"
      disabled={disabled}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
      className="px-11 py-4 tracking-link aria-disabled:cursor-wait aria-disabled:opacity-60"
    >
      {pending ? ORDER_COPY.adding : ORDER_COPY.addToCart}
    </Button>
  );
}
