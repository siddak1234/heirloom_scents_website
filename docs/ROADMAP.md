# Roadmap

What is left to build, with the decisions it depends on. Phases 1 and 2 are
done, and so is the website half of Phase 3. What remains is setting up the
Shopify store itself — `docs/SHOPIFY.md` is that checklist — and three content
decisions that are the owner's:

- **The newsletter.** The Subscribe band on `/` and `/events` checks the
  address, then says the list isn't open yet. Connect a list provider, or
  remove the band.
- **The founder.** `/about` shows "Founder name & bio to come" and an empty mat
  for the portrait.
- **The © year.** Every footer prints `SITE.copyrightYear`, 2026. Keep it as
  the year of first publication, or move it each January.

The site is live at heirloomscents.com and matches the redesigned Claude Design
project. `docs/DESIGN-PARITY.md` records every deviation; `docs/DEPLOYMENT.md`
covers environment and backends.

---

## The three decisions to make first

### 1. Booking: Calendly, free plan — DECIDED

The booking screen was built and beautiful, and it was still the wrong thing to
own.

**The deciding argument was double-booking.** The implementation at the time
had no connection to anyone's real calendar. `StaticAvailability` reported every
non-Sunday, non-Monday slot as free, so it would take a 3:00 PM consultation
that was already a dentist appointment, and nothing in the codebase could know
otherwise without integrating Google or Outlook — which is most of what a
scheduling product is. Reminders, reschedule, cancellation, timezone and DST
correctness, and an owner-facing dashboard were all unbuilt and all standard in
a scheduler.

It also took **Supabase and Resend off the critical path**: the booking stopped
evaporating the day it was embedded, with no API keys to provision.

**Free plans differ sharply, and it decides which one.**

|                      | Calendly free         | Cal.com free                     |
| -------------------- | --------------------- | -------------------------------- |
| Event types          | **One**               | Unlimited                        |
| Calendar connections | **One**               | Unlimited                        |
| Reminders            | **Paid only**         | Included                         |
| Payments             | Paid only             | Included                         |
| Theming              | Brand colour and font | Deeper; also self-hostable (MIT) |
| Next tier up         | $10/seat/mo annual    | ~$12/user/mo annual              |

**Decision: Calendly, free plan.** The two limits that argued against it do not
apply here. One event type is enough — the occasion (wedding, graduation, other)
is a question on the booking form, not a separate event type. Reminders are paid
only, and are not needed because the consultation lands on the owner's real
calendar. Video conferencing is free on every Calendly plan, so the booking
creates its own Teams, Meet or Zoom link.

No payment is taken: the consultation is free.

Note the mechanics, because they are often misread. The booking does not send an
email that then has to create an invite. Calendly writes the event straight into
the owner's connected calendar with the video link attached, and emails both
sides as a notification.

**What it costs in code — revised.** The first plan replaced the right column
with Calendly's inline embed (PR #4, closed unmerged). The owner wanted the
site's own form kept, with a phone number, a free-text "Other" occasion and
notes. So the form stays and Calendly sits behind it:

- The calendar and times are **read live** from Calendly's API with a read-only
  token. Free plan, no upgrade needed for this.
- **Booking through the API is paid-only** (Standard, $10–12/month). On free,
  Reserve opens Calendly's own window at the chosen time with every answer
  pre-filled, and the guest clicks Schedule Event. Upgrading later would let
  Reserve book directly; the form and availability code would not change.

Deleted as planned: `availability.ts`, `store.ts`, `notify.ts`, `ics.ts`, the
bookings route, `src/lib/env.ts` and their tests, plus the `ics` dependency.
Kept: the calendar, the time picker, the form and the confirmation screen.

### 2. Commerce: Shopify as the engine, this site as the storefront

Two separate jobs. Do not conflate them.

**A deposit taken at booking** → Stripe, or Cal.com's built-in payments. No
catalogue, no shipping. Days.

**Bottles that ship to customers** → Shopify. The reason is not the cart; carts
are easy. It is everything behind the cart: sales-tax nexus, live carrier rates,
inventory, refunds, fulfilment, and an admin a non-technical owner can run
without a developer. That is months to build here and then yours to maintain
forever.

The prebuilt routes, with their actual costs (Shopify's, 2026-12-07):

|                   | Monthly                     | Per sale               | Checkout               | Admin & fulfilment |
| ----------------- | --------------------------- | ---------------------- | ---------------------- | ------------------ |
| **Shopify Basic** | $39, or $29 billed yearly   | 2.9% + 30¢ online card | Shopify-hosted         | Full               |
| **Snipcart**      | $20 floor, then 2% of sales | + gateway fees         | **Stays on your site** | Thinner            |

Shopify's Starter plan ($5 + 5%) is closed to new stores.

**Recommended: Shopify Basic, surfaced headlessly through this Next.js app.**
The Storefront API reads products, this app renders the scents and the cart on
`/order` in the existing design, and checkout hands off to Shopify's hosted
checkout. Shopify's own documentation and plan terms allow exactly this on
Basic — the $40k–150k figures quoted around "headless Shopify" are agency build
costs, not a platform requirement.

Why not Snipcart: it keeps checkout on-site, which is genuinely nicer, but
leaves you writing shipping logic through webhooks and bolting on a tax
service. For a product with carrier restrictions that is the wrong place to be
improvising.

**Decided and built:** Shopify Basic, headless. The checkout can sit on
`checkout.heirloomscents.com` on Basic — a CNAME to Shopify made the primary
domain. Shopify Plus (from $2,300 a month) is not needed for that.

> **The constraint that decides whether retail is viable at all:** alcohol-based
> perfume is a flammable liquid. USPS carries it by ground only, as a Limited
> Quantity shipment (the mark that replaced ORM-D in 2021), and never abroad.
> Shopify's own USPS labels can't carry hazardous materials, so labels come from
> Pirate Ship or USPS Click-N-Ship; Shopify's shipping zones limit where it
> ships. `docs/SHOPIFY.md` Stage 5 has the rules.

### 3. Social icons: Instagram only — DONE

Lucide **removed its brand icons** — `Instagram`, `Facebook`, `Twitter` and
`Youtube` are all absent from its 6,299 exports, and TikTok never existed there.
Instagram's glyph is therefore [Simple Icons](https://simpleicons.org)' path
(CC0), inlined in `src/components/primitives/instagram-link.tsx` rather than
adding the package for one icon.

The artboards draw **no** social icons anywhere, so this is a small design
addition rather than a port. `@heirloomscents` is now a link to the Instagram
profile, with the glyph beside it, in the home footer's Contact column and the
About contact block. **No TikTok:** there is no account.

---

## Phase 1 — Calendly behind the site's own form

The hand-built calendar stays; what it showed was fake. It now shows Calendly's
live availability, and Calendly makes the booking. Supabase, Resend, Turnstile,
`.ics` generation and the hard-coded trading rules go — Calendly owns all of
that. See decision 1 for why the form was kept rather than embedding Calendly.

### Calendly — done 2026-10-27

- [x] Calendly account, free plan
- [x] Connect the owner's real calendar, so it cannot double-book
- [x] One event type: 30 minutes, "Heirloom Scents consultation", video link
- [x] Questions: Phone number, Occasion (one line), Anything else we should know?
- [x] Read-only token (`users:read`, `event_types:read`) in Vercel as
      `CALENDLY_TOKEN`, Sensitive, Production and Preview

### Build — done

- [x] `/api/availability` reads open times live from Calendly, cached 60s at the
      edge; the calendar greys every day Calendly has no time on
- [x] Times shown in the visitor's own zone, labelled with it
- [x] Required phone, normalised to E.164; "Other" opens a free-text occasion;
      optional notes
- [x] Reserve opens Calendly's window at the chosen time, every answer
      pre-filled; the confirmation waits for Calendly's `event_scheduled`
- [x] Honest fallbacks: no token → Instagram panel; Calendly down → retry
- [x] CSP admits exactly `assets.calendly.com` (script, style, img) and
      `calendly.com` (frame)
- [x] e2e against a local stand-in for Calendly's API, at all four viewports

### Deleted

- [x] `availability.ts`, `store.ts`, `notify.ts`, `ics.ts`, `format.ts`, the
      bookings route, `src/lib/env.ts`, and their tests
- [x] The `ics` dependency; `SITE.hostEmail`; the honeypot (there is no server
      submit for a bot to reach)

### Gate

- [x] `npm run verify` green, `knip` reporting zero unused files, exports or
      dependencies
- [x] A real test booking on a preview: pre-filled answers arrive in Calendly
      (phone format included), the event lands on the calendar with a working
      meeting link, both emails arrive, the time disappears from the calendar
      within a couple of minutes

This closed the item that mattered most: the live site took enquiries and lost
them.

## Phase 2 — Instagram link — done

- [x] **Instagram** — the handle links to the profile, with the Simple Icons
      glyph, in the home footer's Contact column and the About contact block.
      See decision 3

## Phase 3 — Shopify Basic, storefront in this app

### This app — done 2026-12-08

- [x] **Order** in the nav after Scents, and in the home Quick Links and the
      `/scents` footer
- [x] `/order`: the scent's bottle on the left; the scents Shopify publishes,
      with prices and "Sold out"; quantity; Add to cart. A slide-out cart drawer
      where lines change and are removed. Checkout hands off to Shopify's hosted
      checkout
- [x] Server-side only, with the Headless channel's private token in Vercel
      (`SHOPIFY_STORE_DOMAIN`, `SHOPIFY_STOREFRONT_PRIVATE_TOKEN`). No browser
      call to Shopify's API
- [x] A scent `/scents` doesn't name shows its photo from Shopify, matted and
      cropped like the bottle photographs; the browser loads it from
      `cdn.shopify.com`, the one origin added to the CSP, for images only
- [x] Every order capped at one 16 fl oz parcel, read from each bottle's
      Shopify "Size" option
- [x] "Opening soon" until both values exist — the page ships live before the
      store does
- [x] Works without JavaScript; WCAG 2.2 AA with the cart open
- [x] e2e against a local Storefront API stand-in at all four viewports, plus
      the closed shop; the six GraphQL operations validated against the
      2026-10 schema
- [x] Shopify's redirect theme packaged in `shopify/` for upload

### Shopify side — `docs/SHOPIFY.md`

- [ ] Basic account; Shopify Payments (Apple Pay, Google Pay and Shop Pay are
      each switched on; PayPal Wallet with Venmo comes inside Payments, but not
      in "Managed" tax mode)
- [ ] Products: Active, a "Scent" and a "Size" option, published to the
      Headless storefront
- [ ] Headless channel: three permissions, the private token into Vercel
- [ ] Shipping: ground only, the 48 states and DC, a flat rate; hazmat labels
      from Pirate Ship or Click-N-Ship, never Shopify's own
- [ ] Texas sales and use tax permit; Texas collection in Shopify
- [ ] Policies: refund, shipping, privacy, terms, contact
- [ ] Email: `hello@` as a Google Workspace alias, DMARC, Google SPF and DKIM,
      the sender address, Shopify's domain authentication
- [ ] Checkout branding; `checkout.heirloomscents.com`
- [ ] Vercel on Pro before taking payments — Hobby is non-commercial only
- [ ] Test order on a preview, then the Production values

---

## Ongoing

- [ ] Watch video bandwidth and image-optimization usage on the Vercel plan
- [ ] Move the Storefront API off `2026-10` before 2027-10-16
      (`src/features/order/lib/storefront-queries.ts`)
- [ ] Keep `announcement.notice` in `src/content/site.ts` current — it names the
      booking year — and decide each January whether `copyrightYear` moves
- [ ] Exclude this folder from whatever syncs `~/Desktop`. It has duplicated
      files into the working tree and once into `.git`, where it broke `git`
      outright
