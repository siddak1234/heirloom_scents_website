"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "@/components/primitives";
import { BOOKING, NAV_ITEMS } from "@/content/navigation";
import { SITE } from "@/content/site";
import { cn } from "@/lib/cn";
import { SITE_HEADER_ID } from "./header-height";

const LINK = "text-label-sm tracking-link whitespace-nowrap uppercase no-underline";

/*
 * The nav and each half of it wrap alike. The 10px row gap keeps the 15.5px-tall
 * links' centres at least 25.5px apart, past the 24px WCAG 2.5.8 asks of small
 * targets.
 */
const ROW =
  "flex flex-wrap items-center justify-center gap-[14px] gap-y-2.5 desk:justify-start desk:gap-[13px]";

/**
 * The links in two halves. Where all six fit, the halves sit on one row and
 * read as one; where they don't — 420px and narrower, or a desk window from
 * 861 to 1045px — the nav breaks between the halves, three and three, rather
 * than leaving the last link alone on a row.
 */
const SPLIT = Math.ceil(NAV_ITEMS.length / 2);

/**
 * The three-column sticky nav: links left, wordmark centred, booking CTA right.
 *
 * The artboards give the current page no link — it renders as a `<span>` with
 * an accent underline. That needs the pathname, which is why this is the one
 * client component in the layout shell.
 *
 * There is no drawer. Below 861px the artboards wrap the whole bar into centred
 * rows, which is the design's own answer to small screens; a hamburger would be
 * invention. See docs/DESIGN-PARITY.md.
 *
 * Wrapping makes the header taller than the design's 79px, so its real height
 * is published as --header-h for the scroll offset and the scent deck's panes
 * (globals.css, --nav-h): by an inline script from the moment the page is
 * parsed (header-height.ts), and by the observer below once it has hydrated,
 * which also covers a header React re-creates.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const header = useRef<HTMLElement>(null);
  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const navItem = (item: (typeof NAV_ITEMS)[number]) =>
    isActive(item.href) ? (
      <span
        key={item.href}
        aria-current="page"
        className={cn(LINK, "border-b border-accent pb-1 text-accent-700")}
      >
        {item.label}
      </span>
    ) : (
      <Link key={item.href} href={item.href} className={cn(LINK, "text-ink hover:text-accent-800")}>
        {item.label}
      </Link>
    );

  useEffect(() => {
    const el = header.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const publish = () => {
      root.style.setProperty(
        "--header-h",
        `${String(Math.ceil(el.getBoundingClientRect().height))}px`,
      );
    };
    publish();
    // Fires when the nav wraps or unwraps, and when the web fonts arrive.
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--header-h");
    };
  }, []);

  return (
    <header
      ref={header}
      id={SITE_HEADER_ID}
      className={cn(
        "sticky top-0 z-60 border-b border-divider bg-bg",
        "flex flex-wrap items-center justify-center gap-[14px] px-6 py-4",
        "desk:grid desk:grid-cols-[1fr_auto_1fr] desk:gap-4.5 desk:px-8",
      )}
    >
      <nav aria-label="Primary" className={ROW}>
        <div className={ROW}>{NAV_ITEMS.slice(0, SPLIT).map(navItem)}</div>
        <div className={ROW}>{NAV_ITEMS.slice(SPLIT).map(navItem)}</div>
      </nav>

      <Link
        href="/"
        aria-label={`${SITE.name} — home`}
        className="flex items-center gap-3.5 text-ink no-underline desk:justify-self-center"
      >
        <Mark height={34} priority />
        <span className="font-heading text-body-lg font-semibold tracking-brand whitespace-nowrap uppercase">
          {SITE.name}
        </span>
      </Link>

      <div className="flex desk:justify-end">
        {isActive(BOOKING.href) ? (
          <span
            aria-current="page"
            className={cn(
              LINK,
              "border border-accent px-5 py-[11px] text-label-lg tracking-nav text-accent-700",
            )}
          >
            {BOOKING.label}
          </span>
        ) : (
          <Link
            href={BOOKING.href}
            className={cn(
              LINK,
              "border border-accent px-4 py-2.5 text-label-lg tracking-nav text-ink",
              "transition-colors duration-350 hover:bg-accent/12",
            )}
          >
            {BOOKING.label}
          </Link>
        )}
      </div>
    </header>
  );
}
