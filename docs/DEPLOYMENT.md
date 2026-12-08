# Deployment

The site is a standard Next.js 16 app and deploys to Vercel with no custom build
configuration. Every route is statically prerendered except three that render
per request: `/api/availability`, which reads Calendly, and `/order` and
`/order/checkout`, which read the buyer's cart from Shopify.

```bash
npm install
npm run verify   # typecheck → lint → format → unit → audits → build → bundle audit
npm run dev
```

## Vercel setup

1. Import the repository. Vercel detects Next.js; leave build and output settings
   at their defaults. Turbopack is the default bundler in Next 16 — no flag needed.
2. Set the Node version to 20.9 or later (the app declares `engines.node >= 20.9`).
3. Add the environment variables below.

## Environment variables

**No secret is committed to this repository.** A change to any of these takes
effect on the next deployment.

Vercel's form asks for each variable's type: **Secret** (write-only once saved)
or **Config** (readable).

| Variable                           | Type       | Environments        | Notes                                                                                                                                         |
| ---------------------------------- | ---------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `CALENDLY_TOKEN`                   | **Secret** | Production, Preview | Calendly personal access token, scopes `users:read` and `event_types:read` only. See Booking below.                                           |
| `CALENDLY_EVENT_SLUG`              | Config     | Production, Preview | Optional. Only needed if the Calendly account ever has more than one active event type — the slug of the one to book.                         |
| `SHOPIFY_STORE_DOMAIN`             | Config     | Production, Preview | The store's `<handle>.myshopify.com` address, from Shopify's Settings → Domains. See Ordering below and `docs/SHOPIFY.md`.                    |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` | **Secret** | Production, Preview | The Headless channel's **private** Storefront API access token. The name must be exact: with a `NEXT_PUBLIC_` prefix the site doesn't see it. |

The canonical origin is not an environment variable. It is `SITE.url` in
`src/content/site.ts`, which the metadata, sitemap, robots file and structured
data all read.

`CALENDLY_API_BASE` and `SHOPIFY_STOREFRONT_API_BASE` also exist, for the
end-to-end suite only: Playwright points them at `tests/mocks/calendly-api.mjs`
and `tests/mocks/shopify-storefront.mjs`. Don't set them in Vercel. Both are
honoured only for a loopback address and never on Vercel (`src/lib/stand-in.ts`),
so a stray value can't send a token anywhere else.

Without `CALENDLY_TOKEN` the site still builds and runs; `/booking` shows an
honest "online booking is briefly unavailable" panel with an Instagram link
instead of a calendar that cannot book. Without both Shopify values, `/order`
says "Opening soon" the same way.

`scripts/audit-bundle.mjs` fails `npm run verify` — in CI, not in Vercel's own
build — if a token name, or code that calls Calendly's or Shopify's API,
reaches a client chunk.

## Booking

Scheduling is **Calendly, on its free plan**, behind the site's own form.

```
Browser                          This server                    Calendly
───────                          ───────────                    ────────
calendar, times ── GET ──> /api/availability ── token ──> REST API (read-only)
Reserve ── opens ─────────────────────────────────────> booking window (iframe)
confirmation <── postMessage "event_scheduled" ─────────┘
```

- **Availability is live.** `/api/availability?month=YYYY-MM` asks Calendly for
  the event type's open times (two requests per month — Calendly allows 31 days
  per request) and returns them with the consultation length and the pre-fill
  map. Vercel's edge caches each month for 60 seconds.
- **The booking itself is Calendly's.** Creating a booking through Calendly's API
  needs a paid plan. On the free plan, Reserve opens Calendly's own window at the
  chosen time with name, email, phone, occasion and notes already filled in; the
  guest clicks **Schedule Event** there. Calendly then writes the event to the
  connected calendar with the meeting link and emails both sides.
- **Nothing is stored here.** There is no database, no webhook and no email
  provider. Calendly is the record of every booking.

A time booked in the 60 seconds the edge holds a month can still show on the
calendar. Calendly's window refuses it, so it cannot double-book.

### Setting up Calendly

1. **Connect the real calendar** — Settings → Scheduling → Calendars. This is
   what stops a consultation landing on a time that is already committed.
2. **One event type** — Scheduling → Event types. Free allows one active event
   type; edit the one Calendly created rather than adding a second.
   - Name "Heirloom Scents consultation", 30 minutes
   - Location: Google Meet, Zoom or Teams, so each booking gets its own link
   - Time zone: Central
3. **Availability** — days, hours, minimum notice and how far ahead guests may
   book are all read live. Whatever Calendly offers is what the calendar shows;
   nothing about the schedule is hard-coded in this site. Discrete windows
   (10:00–10:30, 12:30–1:00 …) produce exactly those times.
4. **Booking questions**, matched **by name** (case and punctuation ignored), so
   their order does not matter:

   | Name                            | Type           | Required |
   | ------------------------------- | -------------- | -------- |
   | `Phone number`                  | Phone number   | Yes      |
   | `Occasion`                      | One line       | Yes      |
   | `Anything else we should know?` | Multiple lines | No       |

   Occasion is deliberately plain text: Calendly cannot pre-fill the typed text
   of its own "Other" option, so the site sends "Wedding" or "Other – Graduation".
   Leave Calendly's text-reminder phone field off — it cannot be pre-filled.
   Calendly's default question, "Please share anything that will help prepare
   for our meeting.", is also accepted as the notes field.

   **Only the notes question is essential.** An answer whose own question is
   missing — occasion or phone — is written into the notes question instead,
   labelled and ahead of the guest's notes, so it still reaches the host's
   booking email:

   ```
   Occasion: Other – Graduation
   Phone: +12145550123

   About 120 guests.
   ```

   Add the dedicated questions to give each answer its own field in Calendly;
   the site moves them there by itself.

5. **Token** — Automations → Integrations & apps → API & Webhooks → Get a token
   now. Scopes `users:read` and `event_types:read`, nothing else: that token can
   read the schedule and cannot book, cancel or change anything. Copy it into
   `CALENDLY_TOKEN` in Vercel, type Secret.

### When something is wrong

Every failure logs one line in the project's **Logs** tab, prefixed `[booking]`.
The token never appears in a log.

| What the guest sees                     | Log                                                     | Cause and fix                                                                                                             |
| --------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| "Online booking is briefly unavailable" | none — the route answers 503                            | `CALENDLY_TOKEN` is not set in this environment. Set it and redeploy.                                                     |
| "We couldn’t load open times"           | `Calendly /users/me → 401 …`                            | The token was revoked or mistyped. Make a new one.                                                                        |
| "We couldn’t load open times"           | `… → 403 … insufficient scope`                          | The token is missing `users:read` or `event_types:read`.                                                                  |
| "We couldn’t load open times"           | `Calendly has 2 active event types (…)`                 | Deactivate the extra one, or set `CALENDLY_EVENT_SLUG`.                                                                   |
| Occasion or phone sits in the notes     | `… has no question for: phone. Its questions: …` (WARN) | Expected when that question does not exist. The log lists the names Calendly has; add or rename to match the table above. |
| Occasion and phone missing entirely     | same, with `notes` in the list                          | Calendly has no notes question either, so there is nowhere to carry them. Add one.                                        |
| Every day greyed                        | none                                                    | Calendly has no open times in that month — check availability, date range and that the calendar is not all busy.          |

## Testing it for real

On a preview deployment, with the token set for Preview:

1. Book a consultation with your own details. The calendar's open times should
   match Calendly's own booking page.
2. Calendly's window opens at the chosen time with every answer already filled
   in — **check the phone number arrived in the right format**.
3. Confirm. The event lands on the connected calendar with a meeting link, both
   emails arrive, and phone, occasion and notes appear on the booking in Calendly.
4. Reload within a minute or two: the booked time is gone from the calendar.
5. Cancel the test booking in Calendly.

## Ordering

Bottles are sold through **Shopify Basic**. This site is the storefront;
Shopify is the checkout and everything after it.

```
Browser                          This server                          Shopify
───────                          ───────────                          ───────
GET /order ───────────────────> page: catalog (cached 5 min) ── private token ──> Storefront API
                                      cart (never cached) ──────────────────────>  2026-10
Add / Update / Remove ── POST ─> Server Actions ─────────────────────────────────>  cart mutations
                                 cart id in an httpOnly cookie on /order
Checkout ── GET ──────────────> /order/checkout ── fresh checkout URL ──────────>
         <── 303 ───────────────┘
browser follows ─────────────────────────────────────────────────────────────────> hosted checkout
```

- **Only this server talks to Shopify's API**, with the Headless channel's
  private token, and no secret is ever in the page. Before checkout the
  browser loads one thing from Shopify: the photo of a scent `/scents` doesn't
  name, from `cdn.shopify.com` — the only Shopify origin in the
  Content-Security-Policy (`src/proxy.ts`), and for images only.
- **Without both values** `/order` says "Opening soon", asks not to be indexed,
  is left out of the sitemap, and calls nothing. The deployment after both
  values are added opens it — no code change.
- **What Shopify must hold** for a bottle to appear, and every setup step:
  `docs/SHOPIFY.md`. Prices, stock, "Sold out" and a new scent's photo come
  from Shopify. The `/scents` scents' photographs and the `/scents` page are
  this site's own content.
- **One parcel per order.** Alcohol-based perfume ships by ground only, and the
  site caps every order at 16 fl oz (`src/content/order.ts`), reading each
  bottle's size from its Shopify "Size" option.
- **Shopify-shaped links** — `/products/…`, `/collections/…`, `/cart`, which
  Shopify's emails and its redirect theme can send here — redirect to `/order`
  (`next.config.ts`).

Failures log one line each, prefixed `[order]`, without the token or any cart
id. One info line names any scent shown with a photo from Shopify because
`/scents` doesn't list it. `docs/SHOPIFY.md` has the table of what each one
means.
