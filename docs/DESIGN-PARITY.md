# Design parity

Every intentional deviation from the Claude Design artboards, with its reason.
Nothing here is an oversight — do not "fix" these back.

Source: project `0c4ed435`, `classical` design system
(`_ds/classical-d888ab7f`), read 2026-09-14. `modernist` and `nocturne` ship in
the project but no artboard references either; they are not ported.

Desktop at 1440px is pixel-faithful. Everything below the design's own
`861px` line is derived from the design language, because the artboards are
authored desktop-only.

---

## Accessibility

The artboards' colour choices were re-measured against the redesign's own
ground, not inherited from the first port. `#1b1611` is a different ground from
the burgundy it replaced, so every pair was recomputed.

### Substitutions on the light ground (`#f3f2f2`)

| Artboard                                     | Implementation       | Measured                                        |
| -------------------------------------------- | -------------------- | ----------------------------------------------- |
| Eyebrows and label text in `--color-accent`  | `--color-accent-700` | 3.02:1 → **5.97:1**                             |
| `.btn-primary`'s label in `--color-accent`   | `--color-accent-700` | 3.02:1 → **5.97:1**                             |
| Link hover in `--color-accent-600`           | `--color-accent-800` | 3.92:1 → **9.10:1**                             |
| Muted text at 62%, 55%, 52%, 48% and 45% ink | **65% ink**          | 4.48 / 3.63 / 3.33 / 2.98 / 2.74:1 → **4.92:1** |

65% is the single muted step, chosen because 63% is the first passing value and
65% still clears 4.5:1 over the confirmation card's `surface/60` ground
(**4.82:1**). The `classical` readme prescribes this substitution directly: _"for
paragraph-size text in the accent use a deep ramp step (`--color-accent-700` on
this ground) rather than the accent itself."_

Link hover is the one case where the design's direction had to invert. The
artboards brighten a link on hover, and on a light ground brighter always means
less contrast — there is no compliant lighter step. Hover therefore deepens
instead.

### Verified as drawn

Everything on the night ground passes unchanged and is kept: cream at 100–55%
measures 14.79:1 down to 5.23:1, and the bright accent on night measures
**5.33:1** — so the accent is kept there, exactly as the artboards set it. On the
light ground the artboard's paragraph alphas (78%, 76%, 74%, 70%, 66%, 64%) all
pass, from 7.50:1 down to 4.76:1, and are untouched. The booking error's
`accent-800` measures 9.10:1 and is kept.

`ink/26` on closed calendar days is kept as drawn: WCAG 1.4.3 exempts inactive
controls, the state is also carried by the `disabled` attribute, and greying is
the convention the design is using. The time column no longer has a disabled
state to style — it lists only times Calendly reports open.

### Structure the artboards could not express

| Artboard                                                                  | Implementation                                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The film lightbox is a plain `<div>`                                      | `role="dialog"`, `aria-modal`, an accessible name, a Tab trap, and focus returned to the tile that opened it                  |
| Hand-rolled calendar button grid, no ARIA grid and no keyboard navigation | `@daypicker/react`, styled to match exactly                                                                                   |
| Hero dot indicators all labelled "Go to slide"                            | Numbered — "Go to slide 1", "Go to slide 2" — plus `aria-current`                                                             |
| One error message beside Reserve                                          | Per-field errors wired through `aria-describedby`, plus the artboard's own combined date-and-slide message                    |
| No skip link                                                              | Skip link to `#main`                                                                                                          |
| Two visible marquee tracks, both readable by a screen reader              | The content once in `sr-only`; both visual tracks `aria-hidden`                                                               |
| Background videos are plain `<video>`                                     | `aria-hidden`, `tabIndex={-1}` — decorative. The lightbox player is user-invoked and keeps its controls                       |
| Scent index rail idle steps at `cream/50` and `cream/40`                  | `cream/70` and `cream/60`. The rail sits at the right edge where the slide gradient is thinnest (0.22), over bare photography |

All seven routes pass axe at WCAG 2.2 AA with zero violations, measured under
`prefers-reduced-motion` so axe sees settled state rather than mid-transition
opacity.

---

## Responsive

The artboards carry exactly one media query — `max-width: 860px` — with the same
rule set on all six. The token layer therefore clears Tailwind's five default
breakpoints and defines one: `desk` at `861px`. The codebase cannot grow a
breakpoint the design never drew.

Ported as drawn: gutters 56px → 24px, every `.hs-cols` grid to one column, the
film grid 4 → 2 columns, the photo interlude 400px → 320px, `h1` → 42px and
`h2` → 30px, the hero filmstrip down to its centre panel alone.

Four deviations, all on the scent deck, where the artboard's fixed geometry
breaks on a phone:

| Artboard                                                     | Implementation                                                                                      | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scroll-snap-type: y mandatory` on `<html>` at every width   | The same, dropping to `proximity` only while a slide is taller than the snapport                    | `mandatory` forces the resting position onto a snap point, so a slide taller than the snapport has its tail permanently unreachable. Desktop slides are a fixed height and cannot overflow. A phone slide has a floor, not a fixed height, and can grow past the screen at a large accessibility text size — `SnapScope` then relaxes the deck to `proximity`, which still lands on a slide edge but never strands text                                                                                                                                                                                                               |
| Slides fixed at `calc(100vh - 79px)` with `overflow: hidden` | At least `calc(100svh - --nav-h)` below `desk`, growing to fit its copy, padded 48px top and bottom | The artboard's fixed height clips the description at 390px. The first port floored it at a flat 560px, which is _shorter_ than every phone viewport bar the SE — a Pixel 7 showed 1.5 slides at once. `svh` is the right unit: `vh` is Safari's large viewport and overshoots while the toolbar shows, and `dvh` reflows mid-scroll. The padding is the port's own (the artboard centres the copy in its fixed height): 48px keeps the tallest slide, 434px at 375px wide, inside the 448px snapport a 375 × 629 phone has under the 180px header, so the deck stays `mandatory` on every phone from 360 × 640 up; at 80px it did not |
| Slide copy padded `0 72px` on an inner div                   | 24px below `desk`                                                                                   | The artboard's own `24px !important` targets `section`; the padding is on a child, so mobile gets 96px a side and a 198px measure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The index rail fixed at `right: 30px` at every width         | Hidden below `desk`                                                                                 | It lands on top of the slide copy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

**No mobile drawer.** The artboards wrap the whole nav bar into centred rows
below 861px, and that is what ships. A hamburger would be invention, so the
first port's drawer is deleted. (The order page's cart drawer is a different
thing — the owner asked for it; see below.)

**Six links wrap three and three.** The artboards draw five links. With Order
added they need 373px in a row below `desk` (368px at `desk`, whose gaps are a
pixel narrower), so the links wrap at 420px and narrower, and on desk windows
from 861 to 1045px, where the artboards' flex row would leave the last link
alone on a line. The links sit in two halves that wrap as units: where
everything fits the halves form one row, identical to the artboard; where it
does not, the nav breaks between them.

**The nav offset follows the real header.** The artboards size the scent
deck's panes and the scroll offset by a fixed 79px nav. Where the bar wraps,
the sticky header is taller. Measured in Chromium and WebKit:

| Width          | Header | Rows                                                     |
| -------------- | ------ | -------------------------------------------------------- |
| 420px and less | 180px  | links three and three, the wordmark, Book an Event       |
| 421–425px      | 155px  | the six links, the wordmark, Book an Event               |
| 426–644px      | 107px  | the six links; the wordmark and Book an Event            |
| 645–812px      | 120px  | the six links and the wordmark; Book an Event            |
| 813–860px      | 72px   | one row                                                  |
| 861–1045px     | 82px   | the `desk` grid, its links three and three in their cell |
| 1046px and up  | 72px   | the `desk` grid on one row                               |

So `--nav-h` takes the measured height whenever it exceeds 79px. An inline
script measures the header as the page is parsed, and again whenever it
re-wraps (a scrollbar or a late font can do that before the page hydrates), so
the first paint already has it and nothing moves when the page hydrates. From
1046px up the header is 72px and the deck is pixel-identical to the artboard.
Without JavaScript nothing measures it, and the offset falls back to the
tallest the header gets — 82px at `desk`, 181px below it: a pane can start a
little low (3px on the desktop artboard), never under it.

---

## Behaviour

| Artboard                                                                                                     | Implementation                                                                                                | Why                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Availability from `hash(iso) % 7` and `(hash + i*3) % 5`                                                     | Live from Calendly: a day is open when Calendly has a time on it                                              | The hash was a mock. Days, hours, notice and reach are now whatever is set in Calendly, so the owner changes the schedule there, not in code. The month arrows reach six months; Calendly's date range decides which of those days open                                                           |
| Four fixed times: 10:00, 12:30, 3:00, 5:30, disabled until a day is picked                                   | The chosen day's open times from Calendly, in the visitor's time zone, labelled with it                       | The list is as long as Calendly's schedule makes it — two columns past six. Before a day is picked the column holds one dashed placeholder instead of four dead buttons, since there are no fixed times to grey out                                                                               |
| Name, email and occasion only                                                                                | Adds a required phone, a "Your occasion" field when "Other" is chosen, and optional notes                     | The owner asked for a number to call. "Other" was not in the artboard's list; free text keeps the dropdown short without turning anyone away                                                                                                                                                      |
| Reserve shows "Calendar invite sent" at once                                                                 | Reserve opens Calendly's window, pre-filled at the chosen time; the confirmation follows Calendly's signal    | Calendly books only on paid plans through its API. On free, the guest confirms in Calendly's window, and this site shows its own confirmation only once Calendly reports the booking — never before                                                                                               |
| A 900ms interval re-mutes and re-plays every background video                                                | `muted` set on the node, playback started from an effect, paused off-screen, poster kept under reduced motion | The interval is a workaround for the design canvas's preview frame, not a production requirement. Four reels on /events must not all decode at once                                                                                                                                               |
| Rail position from a scroll listener calling `getBoundingClientRect()` on 8 nodes per frame                  | `IntersectionObserver`                                                                                        | Identical behaviour, off the main thread                                                                                                                                                                                                                                                          |
| Dark-ground hover tints at 16% and 18%                                                                       | 16%                                                                                                           | A 2% alpha difference on a hover state is imperceptible; two variants are not worth the surface                                                                                                                                                                                                   |
| `<image-slot>` drag-drop placeholders                                                                        | `next/image`                                                                                                  | The slot is a design-canvas scaffold, not a production component                                                                                                                                                                                                                                  |
| An email field and a Subscribe button with no destination                                                    | Validates, then states the list is not open yet                                                               | There is no subscription backend. Accepting an address and discarding it silently is not an option — see `docs/REVAMP-PLAN.md` §9                                                                                                                                                                 |
| An empty image slot in About's founder block                                                                 | A labelled empty mat                                                                                          | No founder portrait exists in the design project. Borrowing an unrelated photograph would misrepresent a person                                                                                                                                                                                   |
| `hello@heirloomscents.com` in the footer, the About contact block, the booking aside and the structured data | Removed entirely; About's third contact column routes to the booking form instead                             | The mailbox does not exist, and the artboards flagged it themselves ("Email & phone stubs, to confirm"). A `mailto:` that bounces is worse than no link, so an e2e test now fails on any `@heirloomscents.com` address or `mailto:` appearing on any route                                        |
| `host@heirloomscents.com — your Heirloom host` in the confirmation's Guests row                              | "Your Heirloom host"                                                                                          | Same reason. Calendly sends the invite from the owner's own account, so the site holds no address at all                                                                                                                                                                                          |
| The film play badge drawn with the ▶ character (U+25B6)                                                      | A Lucide `Play` inline SVG                                                                                    | macOS and iOS give U+25B6 an emoji presentation, so the badge rendered as a colour emoji. The classical readme's instruction is "Use Lucide icons throughout" and its manifest specifies "Lucide — inline SVG on currentColor", so the artboard's glyph was the shortcut, not the system's intent |
| The film lightbox's arrows flanking the player at every width                                                | Below `desk` the row wraps: player on its own line, both arrows centred beneath it                            | The player is capped at 80vw, so 80vw + two 46px arrows + two 28px gaps + 48px padding overflows every phone — previous sat at x=-35 and next ran 35px past the right edge on a 390px screen. Above `desk` the artboard's single row is untouched                                                 |
| The hero's 52px arrows at `top 50%`, inset 32px, at every width                                              | Below `desk`: 44px circles in the bottom corners, centred on the slide bars, which rise to 32px               | Centred on a phone they sat on the subtitle: at 390px they covered its first and last words                                                                                                                                                                                                       |
| `scroll-snap-type` set on `<html>` by the page                                                               | A class toggled on `<html>` for the lifetime of `/scents`                                                     | A route cannot style the html element in the App Router — it belongs to the root layout                                                                                                                                                                                                           |

Reduced motion is honoured beyond what the artboards specify: the hero
slideshow and the testimonial pager stop auto-advancing, Ken Burns and the
marquee freeze, background videos hold their poster frame, and the scent deck's
snap is released.

---

## Type and colour

The artboards set **34 distinct font sizes** and **11 tracking steps** inline,
and spend 13 ink alphas, 11 cream and 3 accent as ad-hoc `color-mix()`
percentages. These collapse into `globals.css`:

- Sizes and tracking become the named `--text-*` and `--tracking-*` scales. Every
  step is one the artboards actually set; rendered sizes are unchanged. The
  `classical` readme is explicit that this is "a fixed scale".
- **No alpha tokens at all.** Tailwind's `/N` modifier compiles `text-ink/66` to
  `color-mix(in srgb, #201f1d 66%, transparent)` — identical to the artboards'
  own inline value, because mixing with `transparent` premultiplies and the srgb
  and oklab paths agree. Verified against a real Tailwind compile.
- **No spacing scale.** The artboards set spacing in raw pixels and reference
  `--space-*` nowhere, so Tailwind's default 4px scale applies and lands on the
  design's rhythm exactly: `p-14` is 56px, `gap-18` is 72px, `pt-25` is 100px.

Two additions to the element layer, both the design system's own and both missed
by the first port:

- `letter-spacing: -0.015em` on `h1`–`h6`. The system sets it and the artboards'
  headings inherit it without restating it.
- `font-weight: 600` as the heading default, with display headings opting down to
  the normal cut per instance, exactly as the artboards do.

`text-wrap: balance` on headings is **not** from the design system. It is kept
from the first port: it changes only where a heading breaks inside the design's
own `max-width`, and it earns its place at the widths the artboards never drew.

`scripts/audit-tokens.mjs` fails the build if a raw hex or `rgba()` appears
outside the token layer (`globals.css`) and its JS mirror (`brand-constants.ts`).
Two files are exempt: the per-scent gradient bases in `src/content/scents.ts`,
which are content, and `src/app/global-error.tsx`, which must render without the
stylesheet.

---

## Changed at the owner's request

Not deviations for a technical reason — content the owner revised after launch,
recorded so the artboards are not mistaken for the current spec.

| Artboard                                                     | Now                                                                                                                                                                                                                                       | When       |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Announcement: "Now booking fall and winter 2026 dates"       | "Now booking dates for 2027"                                                                                                                                                                                                              | 2026-10-27 |
| Home: "Tried & Treasured — Popular combinations", four cards | Removed. The scent row now leads straight into the marquee                                                                                                                                                                                | 2026-10-27 |
| Home: "We are Heirloom." and one justified paragraph         | "Created for unforgettable celebrations.", two paragraphs and an italic closing line; label and link unchanged                                                                                                                            | 2026-10-27 |
| Events: the second film                                      | The studio's own October 2026 event reel                                                                                                                                                                                                  | 2026-10-27 |
| Events: Private Events photographed with `brand-glasses`     | `brand-bar-dispensers` — the bar itself. `brand-glasses` stays in the home filmstrip                                                                                                                                                      | 2026-10-27 |
| Home: the story block's `brand-gold-stand` photograph        | `brand-bar-cart` — the Perfume Bar cart. `brand-gold-stand` stays on the second hero slide                                                                                                                                                | 2026-10-27 |
| Experience hero: `photo-step2-blend` still, at 36%           | `reel-bar-pan`, a looping pan across the cart, at the same 36% under the same veil                                                                                                                                                        | 2026-10-27 |
| The nav's five destinations                                  | Six: Order after Scents, styled like the others; wrapped, they break three and three (see Responsive). Also in the home Quick Links and the `/scents` footer                                                                              | 2026-12-08 |
| No order page                                                | `/order`, which no artboard draws. Built from existing pieces — `Plate`, `Eyebrow`, `FormHeading`, `Field`/`Select`, `Button`, the split footer — with the scent bottle on the left and the scents, quantity and Add to cart on the right | 2026-12-08 |
| No cart                                                      | A cart drawer sliding in from the right: a modal dialog with JavaScript, a `#cart` target without it                                                                                                                                      | 2026-12-08 |
| Home footer and About: `@heirloomscents` as plain text       | A link to the Instagram profile, with Instagram's glyph from Simple Icons — Lucide has no brand marks                                                                                                                                     | 2026-12-07 |

---

## Not carried over

Of the 32 files in the project's `assets/`, **27 are referenced** by an artboard
and are imported. These five groups are not:

- The eight `bg-<scent>.png`. The first import left open whether they were meant
  as slide grounds; the redesign **answers it — no.** The slides use `bottle-*`,
  and no artboard references a `bg-<scent>` file.
- `hs-emblem-burgundy.png`, `hs-emblem-cream.png`, `hs-emblem-gold.png` — the
  three real images from the first import, superseded by `hs-mark.png`, which
  the redesign uses 17 times.
- `hs-monogram-tan.png` — the social avatar, referenced by no artboard.
- `photo-cart-curtain`, `photo-cart-hero`, `photo-hero-bg`, `photo-setup-blue`,
  `photo-setup-sage` — stranded by the redesign's new section set.
- `ios-frame.jsx`, `image-slot.js`, `support.js`, `screenshots/`, `uploads/` —
  canvas runtime and working files from the design session.

`npm run audit:assets` fails the build in both directions: a file on disk that
nothing references, and a manifest entry with no file.
