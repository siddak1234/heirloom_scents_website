# Shopify — setting up ordering

The website side of ordering is built and deployed. Until two values are in
Vercel, `/order` shows **"Opening soon"** with an Instagram link, asks search
engines not to index it, and makes no call to Shopify. This page is everything
left to do, in order: the Shopify account, the two values for Vercel, the DNS
records, and the go-live checks.

**In short**, in this order:

1. **Before you start** — Vercel on Pro, Shopify Support's answers, and the
   facts only you can supply.
2. **A. The Shopify account** (A1–A41) — the store, payments, products, the
   Headless channel, shipping, taxes, policies, email, checkout and test mode.
   Two things to keep from it: the store's `<handle>.myshopify.com` address
   (A2) and the private access token (A18).
3. **B. The two values for Vercel** — those two, in Vercel → project
   **heirloom-scents-website** → Settings → Environment Variables, as
   `SHOPIFY_STORE_DOMAIN` (Config) and `SHOPIFY_STOREFRONT_PRIVATE_TOKEN`
   (Secret). Never in the repository.
4. **C. DNS records** — in Vercel → Domains → heirloomscents.com.
5. **D. Going live** — test on a preview first (G0–G10), then switch
   production on (G11–G14).

A printable copy of this page is `docs/SHOPIFY.pdf`; `npm run docs:pdf`
rebuilds it after an edit.

Menu paths are Shopify's, Vercel's and Google's own wording as documented on
2026-12-07. "(likely)" marks a path seen only in search results; "test on the
preview" marks behaviour Shopify does not document.

## How an order works

1. On heirloomscents.com the buyer opens **Order** in the nav.
2. `/order`: the bottle on the left, the scents on the right — prices and
   "Sold out" come from Shopify — then a quantity and **Add to cart**.
3. The cart slides out. Quantities can change; lines can be removed.
4. **Checkout** goes to Shopify's checkout (your logo and colours). With the
   checkout subdomain set up, the address bar reads
   `checkout.heirloomscents.com`; otherwise `<handle>.myshopify.com`. Buyers
   paying with Shop Pay may be moved to shop.app (Shopify staff, not in its
   docs).
5. Payment: card, Apple Pay, Google Pay, Shop Pay, PayPal, Venmo (US, in the
   Venmo app's browser). PayPal and Venmo are not available if Shopify runs the
   store's sales tax ("Managed" mode).
6. Shopify's thank-you page shows the order number, items and a Track with
   Shop button, and Shopify emails the confirmation. That is the order
   confirmation — the site does not show one of its own.
7. "Continue shopping" goes back to heirloomscents.com through the redirect
   theme (step A20).

Shopify keeps payment, tax, shipping rates, order emails, tracking and refunds.
The site shows the scents and holds the cart.

## What updates itself, and what doesn't

- **Automatic**, within five minutes (then load `/order` twice): prices,
  stock, "Sold out", which scents are for sale, and new scents, sizes or
  products — as long as each follows the product rules in Stage 3 (A13). A
  new scent is listed after the `/scents` ones, with its photo from Shopify
  (A15) in the same mat and wide frame as the other bottles.
- **The checkout always charges Shopify's live price**, even inside those five
  minutes.
- **Not automatic:** the `/scents` page — its scents, notes and photographs —
  is the site's own content and changes only with a site edit. A new scent
  without a usable photo of its own in Shopify (A15) is shown with the
  generic bottles photo.

---

## Before you start

- [ ] **Vercel plan.** Vercel's terms limit the free Hobby plan to
      non-commercial use, and a shop is commercial. Move the team to **Pro**
      ($20 a month per developer seat) before taking orders: Vercel → team
      **siddak-singh-bhatias-projects** → Settings → Billing. Pro also keeps
      runtime logs for a day instead of an hour, which the troubleshooting below
      relies on.
- [ ] **Ask Shopify Support**, before setting up payments:
  1. Is alcohol-based perfume allowed on Shopify Payments, and on the Shop
     channel? Shop bars "hazardous and non-shippable materials", Shopify's
     dangerous-goods page lists perfume, and Managed tax mode (A7) needs
     every product on Shop.
  2. Are orders from a Headless storefront covered by "US sales tax managed by
     Shopify"?
  3. Where is PayPal Wallet switched on for a US store?
  4. Can the Headless channel issue keys during the free trial?
  5. Does a new sender address get a verification email?
- [ ] **Facts only you can supply:**
  - The perfume's **flash point**, from its safety data sheet (SDS). At 20°F
    or lower it cannot be mailed at all. The site caps every order at
    **16 fl oz** whatever the flash point — USPS's guidance to counter staff
    allows 16 oz per package.
  - Whether the spray cap is a "secure closure" (a screw cap of at least 1.5
    turns; friction tops are not allowed). If unsure, ask USPS's Pricing and
    Classification Service Center.
  - Whether the business already holds a **Texas sales and use tax permit**.
  - The **ship-from address**. Texas charges local tax by where an order ships
    from.
  - **Retail bottle labels** (FDA): product name, net quantity, distributor
    name and place, ingredients, and a US address, phone or website for
    reaction reports.
  - Whether US cosmetics sales averaged under $1M a year over three years
    (exempts FDA facility registration and product listing; reaction reporting
    still applies).
- [ ] **Who signs in where.** Only the store owner can activate Shopify
      Payments, with the business's identity and bank account. A developer can
      join Shopify as a collaborator (A8). Vercel and DNS: the Vercel login.
      Google Workspace mail signing: a Google super administrator.

## A. The Shopify account

### Stage 1 — Account and plan

- [ ] **A1. Create the store.** Shopify's free trial (3 days, no card; most
      plans then cost $1 a month for the first three months).
- [ ] **A2. Rename the store address, once.** New stores can be given a random
      address. Settings → Domains → hover the `.myshopify.com` line → pencil
      → new name → **Add domain**. You can rename it only once; the original
      stays your login identifier. **Write down `<handle>.myshopify.com`** —
      it is the first Vercel value.
- [ ] **A3. Store details.** Settings → General: store name, store address,
      legal business name, currency **USD**, time zone Central, weight unit.
- [ ] **A4. Location.** Settings → Locations: one location at the
      ship-from address, set as the default, with "Inventory at this location
      is available to fulfill online orders" on.
- [ ] **A5. Two-step sign-in.** Your profile → Security → Turn on two-step
      (likely). Shopify Payments requires it. Keep the backup codes in a
      password manager.
- [ ] **A6. Choose Basic.** Settings → Plan → Change plan (likely) → Basic,
      $39 a month or $29 a month billed yearly. Card for Shopify's own bills:
      Settings → Billing → Billing profile → Payment methods. Shopify's 1%
      back on sales, as credit on its bill, counts only the six months after
      the first plan invoice — so choose the plan close to launch.
- [ ] **A7. Check the tax mode.** Settings → Taxes and duties → United
      States. New stores may start in **Managed** mode: Shopify collects and
      remits tax, but PayPal can't be used, and every product must be on the
      Shop channel with an image, description and category. With Support's
      answers, keep it or switch to **Self-directed** (Managed → Self-directed →
      Save → reason → Confirm). **Switching can't be undone.**
- [ ] **A8. (Optional) Developer access.** Settings → Users → Users &
      permissions → Security → copy the 4-digit collaborator request code →
      give it to the developer → accept their request, including "Apps and
      channels".

### Stage 2 — Payments

- [ ] **A9. Activate Shopify Payments.** Settings → Payments → Activate
      Shopify Payments (the button may read "Set up" or "Complete setup").
      Have ready: photo ID, proof of EIN for a business (IRS SS-4, CP575 or
      147c), proof of address from the last six months, every owner of 25% or
      more, and the name buyers see on card statements. Finish it before taking
      real orders — unfinished setups cancel orders after a deadline.
- [ ] **A10. Payouts.** Add a US checking account in USD that accepts ACH,
      then Shopify Payments → Manage → Payouts → schedule (daily, weekly or
      monthly). The first payout takes at least three business days.
- [ ] **A11. Wallets.** Turn on Apple Pay, Google Pay and Shop Pay — each has
      its own switch under Settings → Payments.
- [ ] **A12. PayPal and Venmo.** In the US there is nothing to connect:
      PayPal Wallet comes inside Shopify Payments (from 3.49% + 49¢), with
      Venmo for eligible buyers. Not available in Managed tax mode. Where to
      switch it on is undocumented — Support question 3.

### Stage 3 — Products

The site reads products straight from Shopify, so these rules matter:

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | If it isn't followed                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status **Active** — not Draft, Unlisted or Archived                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Not shown. Unlisted products are left out of the list the site reads                                                                                                                                                                                                                                    |
| Published to the **Headless storefront** (A16, A19)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Not shown                                                                                                                                                                                                                                                                                               |
| An option named **Size** whose value is one bottle's size, written once in digits: `50 mL`, `1.7 oz`, `1/2 oz`, or both units side by side, `1.7 oz / 50 mL` (rounded ounces are fine). A set's Size is its total: `100 mL` for two 50 mL bottles. Written as its parts (`50 mL + 50 mL`, `2 x 50 mL`, `30/50 mL`, `2 mL each`) it isn't offered; written as one bottle (`Duo 50 mL`) the site can't tell, and counts one bottle. No ranges, decimal commas (`1,7 oz`), `½`, spelled-out units, or a word stuck to the number (`Vol.50ml`) | Not offered, and the log names it — the 16 fl oz limit can't be checked without it                                                                                                                                                                                                                      |
| The scent named exactly as on `/scents`: an option named **Scent** (one product, a variant per scent), or the product's title (a product per scent). Case and spacing don't matter                                                                                                                                                                                                                                                                                                                                                         | Still offered, as a new scent: listed last, with its photo from Shopify (A15) or else the generic picture, and the log names it. Any option besides Scent and Size is added to the name, so scents under an option named anything else show as "‹product title› — ‹scent›": rename that option to Scent |
| Inventory tracked, "Continue selling when out of stock" off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Can oversell. Shopify trims or refuses an add only when stock is tracked                                                                                                                                                                                                                                |

- [ ] **A13. Create the product.** Products → Add product. Variants →
      "+ Add options like size or color":
  - Option **Scent**, values exactly: Saffron Amber, Golden Vanilla,
    Midnight Vanilla, Velvet Coffee, Citrus Rose, Ivory Petals, Berry Cloud,
    Velvet Lychee Rose — only the ones you sell.
  - Option **Size**, value e.g. `50 mL`. Required even with one size.
  - Status **Active**.
- [ ] **A14. Each variant.** Price, SKU, stock at your location (A4),
      "Physical product" on with a weight, inventory tracked, "Continue selling
      when out of stock" off, "Charge tax on this product" on.
- [ ] **A15. Photos.** One per variant, for checkout and Shopify's emails.
      `/order` shows the site's own photograph of each scent on `/scents`. A
      new scent shows its photo from Shopify instead, cropped to the wide shape
      of the other bottle photos (1024 × 572, about 16:9): upload it landscape,
      at least 1200 px wide, with the bottle in the middle, and give it to the
      scent's variants. A variant given no photo shows its product's main
      (first) one. The site uses a photo only when it is plainly that scent's
      alone, and otherwise shows the generic picture:
  - In a product holding several scents, the main photo is never used:
    Shopify shows it for any variant without a photo of its own. Put first a
    photo that is no one scent's, such as a group shot.
  - In a product holding one scent — by its title, or with a single Scent
    value — the main photo stands for that scent when a variant has none, so
    make it a photo of that scent.
  - A photo that two scents show is neither's.
  - A product per scent with an option besides Size (a strength, say) reads as
    several scents, so neither its main photo nor one photo given to all its
    variants is used. Drop that option, or name the scent in an option called
    Scent: under a Scent option, the others don't count.

### Stage 4 — The Headless channel and its key

- [ ] **A16. Install Headless.** apps.shopify.com/headless (free, made by
      Shopify) → install → **Create storefront**, named e.g.
      "heirloomscents.com". If it isn't under Sales channels, search "Headless"
      in the admin. The pricing page's "1" headless storefront on Basic
      counts Hydrogen storefronts; this channel allows up to 100.
- [ ] **A17. Permissions.** Sales channels → Headless → your storefront →
      Manage API access → beside Storefront API, **Manage** → Storefront API
      permissions → edit. Allow these three, then Save:
  - product listings — `unauthenticated_read_product_listings`
  - read checkouts — `unauthenticated_read_checkouts`
  - write checkouts — `unauthenticated_write_checkouts`

  The on-screen labels may differ from these scope names. Inventory counts
  are not needed: the site shows only "Sold out".

- [ ] **A18. Copy the private token.** Same page → Credentials →
      **private access token** → copy it into your password manager. It is the
      second Vercel value. Never email or message it. The public token is not
      used.
- [ ] **A19. Publish the product to the storefront.** The product → Publishing
      → tick the Headless storefront → Save. Without this the site sees
      nothing. Untick Shop only if you chose Self-directed tax (A7).
- [ ] **A20. Keep the Online Store and install the redirect theme.** Don't
      uninstall the Online Store — the checkout subdomain targets it. The theme
      sends anyone who lands on the Shopify storefront, including "Continue
      shopping" after an order, to heirloomscents.com. It is in this repository,
      ready to upload: `shopify/hydrogen-redirect-theme.zip` (see
      `shopify/README.md`).
  1. Online Store → Themes → **Add theme** → **Upload zip file** → choose
     `hydrogen-redirect-theme.zip`.
  2. **Customize** it → Theme settings → Storefront → **Hostname** =
     `heirloomscents.com` (no `https://`). Leave Custom redirects empty: the
     site itself sends `/products/…`, `/collections/…` and `/cart` to
     `/order`.
  3. **Publish**.
- [ ] **A21. Don't make the store public yet.** That is G5.

### Stage 5 — Shipping

Alcohol-based perfume is a flammable liquid: USPS ground only, never by air,
never abroad.

- [ ] **A22. Shipping model.** Settings → Shipping and delivery. Note whether
      you see shipping profiles or "shipping options by market" — the menus
      differ.
- [ ] **A23. Package.** Packages → Add package: the box's outside size and
      empty weight; set it as the default.
- [ ] **A24. Where you ship.** Shipping zone United States. Untick Alaska and
      Hawaii (for now), Puerto Rico, Armed Forces (AA, AE, AP), Guam, American
      Samoa, Northern Mariana Islands, US Virgin Islands, Micronesia, Marshall
      Islands and Palau. There is no 48-state preset.
- [ ] **A25. Rate.** One flat rate, or flat with free shipping over an amount,
      named e.g. "USPS Ground Advantage, 2–8 business days". Price it for a
      full 16 fl oz parcel at 2027 Ground Advantage prices (on 2027-01-17 base
      prices rise 5.9% and the fuel surcharge goes from 8% to 11%). Never offer
      Priority Mail or Express — they fly.
- [ ] **A26. Leave the add-to-cart limit alone.** Settings → Checkout →
      Advanced preferences → Add-to-cart limit limits each scent separately,
      not the order. The site enforces the 16 fl oz order limit itself.
- [ ] **A27. Labels, outside Shopify.** Perfume is a hazardous material,
      and Shopify's own labels can't carry one: its USPS and FedEx pages say
      so, and its UPS labels have no hazmat option. That covers its return
      labels and Shopify Flow's automatic label buying too. So Shopify's
      label discounts and label insurance don't apply here; USPS Ground
      Advantage includes $100 of insurance itself.
  - Buy labels in **Pirate Ship** (by its own help: a hazmat checkbox, and it
    marks the Shopify order fulfilled with tracking; in Pirate Ship, choose
    whether it or Shopify emails the buyer) or **USPS Click-N-Ship** (its
    hazmat step names perfume; it imports a Shopify order export, and you add
    the tracking in Shopify). Declare hazmat on every label, return labels
    too. Don't add both signature confirmation and insurance to one parcel:
    USPS forbids combining extra services on hazmat.
  - Every ground hazmat parcel needs one of "Address Service Requested",
    "Forwarding Service Requested" or "Return Service Requested" ("Change
    Service Requested" isn't allowed). Check the first printed label shows
    one, or add it.
  - Packing (USPS PI 3A): a secure screw cap, cushioning that absorbs leaks,
    sealed inner packaging, a rigid outer box (200 lb burst or 32 ECT), no
    Priority Mail boxes.
  - Marks: the DOT Limited Quantity mark (the version without a "Y") on the
    address side, at least 100 mm a side (50 mm on a small box). Once a
    parcel holds more than 4 oz of liquid, orientation arrows on two opposite
    sides, with the caps up.
  - Hand parcels over at a USPS counter, or book a USPS Package Pickup and
    tick its HAZMAT choice. Keep several together, apart from other mail, in
    a container marked "HAZMAT".
  - Count the bottles before buying each label.
  - **Each order:** buy its label, then Orders → the order → **Mark as
    fulfilled** → paste the **Tracking number** (or scan the label's barcode
    in the Shopify app) → turn on **Notify customer** → Mark as fulfilled.
    The buyer gets Shopify's shipping email with a Track with Shop link, and
    Shop and the order status page follow the parcel. Pirate Ship does this
    itself; check the first order. In Click-N-Ship, leave "Send recipient
    tracking notifications" off, so the buyer gets one email, not two.
  - Keep fulfillment manual, the default: Settings → General → Order
    processing → leave "Automatically fulfill the order's line items" off.
    Otherwise orders are marked shipped before any label exists.
  - Orders placed in the Shop app or an AI chat go straight to Shopify's
    checkout, without the site's 16 fl oz check. Ship one over 16 fl oz as
    several parcels.

### Stage 6 — Taxes

- [ ] **A28. Texas permit — start now.** comptroller.texas.gov → sales and
      use tax permit (online, or Form AP-201). Free, though a bond may be
      required; takes 2–3 weeks; needed even if Shopify manages tax. Keep the
      taxpayer number.
- [ ] **A29. Texas collection (Self-directed only).** Settings → Taxes and
      duties → United States → Texas → Set up tax collection → **Sales tax
      ID** → Collect taxes. Shopify Tax is free up to $100,000 of lifetime
      sales, then 0.35% per order (at most $0.99). You file Texas returns
      yourself; the Comptroller assigns how often.

### Stage 7 — Policies

- [ ] **A30. Written policies.** Settings → Policies:
  - Refund: the return deadline, the return address, who pays return
    shipping — and how perfume comes back. Shopify's return labels can't carry
    hazmat. Either attach a hazmat-declared label bought outside Shopify
    (Orders → the order → Return → **Upload a return label**), which the buyer
    must pack and mark as in A27, or take no returns: on this page, under
    **Return and cancellation rules**, set the return window to **No
    returns**. Marking perfume a final sale instead would also stop buyers
    asking to cancel an order.
  - Shipping: ground only, where you ship, how long you take to ship.
  - Privacy, Terms of service, Contact information (email, phone, address).

  They appear in the checkout's footer.

### Stage 8 — Email (the DNS and Google steps can be done now)

Shopify sends order and shipping emails either way. Without these steps they
come from `store+123@shopifyemail.com`.

- [ ] **A31. A mailbox.** In Google Workspace, make
      `hello@heirloomscents.com` an alias or group that reaches you, and send
      it a test.
- [ ] **A32. DMARC.** DNS record (section C): TXT, Name `_dmarc`, Value
      `v=DMARC1; p=none`.
- [ ] **A33. Google's SPF.** DNS record: TXT, Name left blank, Value
      `v=spf1 include:_spf.google.com ~all`.
- [ ] **A34. Google's DKIM** (super administrator). Google Admin → Apps →
      Google Workspace → Gmail → Authenticate email → Generate new record
      (2048-bit, selector `google`) → add it as a TXT record at
      `google._domainkey` → Start authentication.
- [ ] **A35. Sender address.** Shopify → Settings → Notifications → Sender
      email = `hello@heirloomscents.com` → Save.
- [ ] **A36. Authenticate the domain for Shopify** (paid plan only). Sender
      email → Email domain authentication → manual setup (automatic setup
      supports only Cloudflare, GoDaddy and IONOS). Add each CNAME it shows
      (section C), then "I updated DNS records". Up to 48 hours.
- [ ] **A37. Order alerts.** Settings → Notifications → Staff notifications →
      Add recipient → send a test. Shopify app → Settings → Store
      notifications → New Orders on.

### Stage 9 — Checkout look and address

- [ ] **A38. Brand the checkout.** Settings → Checkout → Configurations →
      Edit (appears once there is a plan and a product). Logo:
      <https://heirloomscents.com/images/brand/hs-mark.png>. Background
      `#f3f2f2`, text `#201f1d`, buttons and small text `#7d5411` — the
      brighter gold `#b68235` is too faint for small text. Fonts from
      Shopify's list. Basic can't change the checkout's layout; that is Plus.
- [ ] **A39. Track with Shop.** Settings → Checkout → Customer contact method
      → confirm "Show a link for customers to track their order with Shop" is
      on (it is by default).
- [ ] **A40. Checkout on your own address** (works on Basic).
  1. DNS record: CNAME, Name `checkout`, Value `shops.myshopify.com`.
  2. Settings → Domains → **Connect existing domain** →
     `checkout.heirloomscents.com` → Next → "I updated DNS records". Add a TXT
     record if asked.
  3. Wait until it shows **Connected** with no "SSL pending" (up to 48 hours)
     and <https://checkout.heirloomscents.com> opens without a certificate
     warning.
  4. Set its **Target** to Online Store, then make it the **Primary** domain.

  **Never** connect `heirloomscents.com` or `www` to Shopify: every checkout
  link would then point at this site and 404. The site refuses such a link
  and logs it.

### Stage 10 — Test mode

- [ ] **A41.** Settings → Payments → Shopify Payments → Manage → Test mode →
      Enable test mode → Save. Test card `4242 4242 4242 4242` succeeds,
      `4000 0000 0000 0002` is declined; any future expiry, a 3-digit CVV, a
      two-word name. Don't fulfill test orders: a label bought for one is
      charged. Pirate Ship imports unfulfilled orders, test ones too — buy
      nothing for them there.

---

## B. The two values for Vercel

The website reads exactly two values. Both live in Vercel, never in the
repository.

| Value                                            | Where in Shopify                                                                       | Vercel name                        | Vercel type |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | ---------------------------------- | ----------- |
| `<handle>.myshopify.com` — no `https://`, no `/` | Settings → Domains, the line ending `.myshopify.com` (A2). Not the admin's address bar | `SHOPIFY_STORE_DOMAIN`             | Config      |
| The private access token                         | Headless → storefront → Manage API access → Storefront API → Credentials (A18)         | `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` | Secret      |

To add them: Vercel → project **heirloom-scents-website** → Settings →
Environment Variables → Add. Tick **Preview** first (G1) and **Production**
at G11.

- Type the names exactly. With a `NEXT_PUBLIC_` prefix the site can't see
  them and stays on "Opening soon" — and any code that read such a name would
  copy the token into the browser's JavaScript.
- A change reaches only **new** deployments. After adding or changing a value:
  Deployments → ⋯ → Redeploy, and wait for **Ready**.
- Team Settings → Security: if "Require separate values" is on, Production
  needs a second token (Headless → Credentials → Rotate → Generate new token).
- `SHOPIFY_STOREFRONT_API_BASE` exists for the test suite only. Never set it
  in Vercel; the site ignores it there.
- Not needed: the public Storefront token, an Admin API token, a webhook
  secret.

**Rotating the token** (if it leaks, or yearly):

1. Shopify: Credentials → Rotate private access token → Generate new token.
   The old one keeps working until you revoke it.
2. Vercel: replace `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` in Preview and
   Production. A Secret can't be read back, only replaced.
3. Redeploy both. Then check with the cart, which is never cached — the
   scents can keep showing from the five-minute cache even with a bad token:
   on `/order` add a bottle and open the cart, then search Vercel's Logs for
   `[order]`. Nothing should appear but a "Not on /scents" line (see G3).
   Only then go on.
4. Shopify: Revoke beside the old token → Delete token.

Never delete the storefront itself — that invalidates every token.

## C. DNS records

DNS for heirloomscents.com is hosted by Vercel (nameservers
`ns1.vercel-dns.com` and `ns2.vercel-dns.com`), not at Name.com. Every record
goes in Vercel → Domains → heirloomscents.com → DNS Records → Add. In
**Name**, type only the part before `.heirloomscents.com`, or leave it blank
for the domain itself. Copy **Value** exactly.

| Record                       | Type  | Name                          | Value                                 | Step |
| ---------------------------- | ----- | ----------------------------- | ------------------------------------- | ---- |
| DMARC                        | TXT   | `_dmarc`                      | `v=DMARC1; p=none`                    | A32  |
| Google SPF                   | TXT   | _(blank)_                     | `v=spf1 include:_spf.google.com ~all` | A33  |
| Google DKIM                  | TXT   | `google._domainkey`           | from Google Admin                     | A34  |
| Shopify email authentication | CNAME | as Shopify shows, prefix only | as Shopify shows                      | A36  |
| Checkout                     | CNAME | `checkout`                    | `shops.myshopify.com`                 | A40  |

Mail for heirloomscents.com already goes to Google (its MX record), so no mail
forwarding service is needed.

## D. Going live

- [ ] **G0. Ready.** Stages 1–9 done, store still private; Support's answers
      in; Vercel on Pro. If it is past July 2027, have the developer update the
      Storefront API version first (see "Later").
- [ ] **G1.** Vercel: add both values for **Preview** only.
- [ ] **G2. Make a preview.** A deployment of `main` is production, so the
      preview comes from a branch: on GitHub, open the repository → the branch
      menu (it reads `main`) → type `preview` → **Create branch preview from
      main**. Vercel builds every branch as a Preview, with the Preview values.
      In Vercel → Deployments, wait for that deployment to show **Ready**, then
      open it with Visit (sign in to Vercel if asked). Delete the `preview`
      branch on GitHub after G12.
- [ ] **G3. Check `/order` on the preview:**
  - the scents you published, with prices, each with its own bottle photo —
    a scent not on `/scents`, its photo from Shopify (A15)
  - "Sold out" where stock is 0
  - Vercel → Logs, within the hour, search `[order]` — nothing should appear
    but a "Not on /scents" line naming any scent you added that `/scents`
    doesn't list
- [ ] **G4. The cart:** add two scents, change a quantity, remove one, try to
      go past 16 fl oz, then remove every line. In Shopify set one scent's
      stock to 1, then add 2 of it: the cart opens with one and says "We don’t
      have that many left" (test on the preview). Then set that scent's stock
      to 0 and add one of a different scent: the cart says "‹scent› has sold
      out and is no longer in your cart". Put its stock back afterwards.
- [ ] **G5. Shopify:** Online Store → Private → Public → **Launch store**;
      turn on test mode (A41); confirm the checkout subdomain is Connected,
      SSL-ready and Primary (or carry on with the myshopify address and repeat
      G6 later).
- [ ] **G6. Checkout from the preview.** It opens on
      `checkout.heirloomscents.com` (or the myshopify address). Check: logo
      and colours, only your shipping rate, Texas tax for a Dallas address
      (likely 8.25%), policies in the footer, and no shipping rate for an
      excluded address such as Hawaii.
- [ ] **G7. Pay with `4242 4242 4242 4242`** — once with an `@example.com`
      email, once with your own inbox. Note whether PayPal shows.
- [ ] **G8. Check:** the order is in Shopify; the staff email and the phone
      alert arrived; your inbox has the confirmation from `hello@` (not
      shopifyemail.com) with a Track with Shop link; "Continue shopping" goes
      to heirloomscents.com, whose `/order` still says "Opening soon" until
      G11. Back on the preview (Vercel → Deployments → Visit), `/order` now
      shows Cart (0).
- [ ] **G9.** Cancel each test order (Orders → the order → More actions →
      Cancel, "Restock inventory" ticked), then delete it.
- [ ] **G10.** **Turn test mode off**, and confirm under Settings → Payments.
- [ ] **G11.** Vercel: add both values for **Production**. Deployments →
      the current production deployment → ⋯ → Redeploy. Wait for Ready.
- [ ] **G12.** On heirloomscents.com: `/order` lists the scents, and
      `/sitemap.xml` now includes `/order`.
- [ ] **G13.** Optional: buy the cheapest bottle with a real card and refund
      it. Card fees are not returned on a refund.
- [ ] **G14. First week:** Shopify Orders and payouts; Vercel Logs (kept a day
      on Pro); the Comptroller's letter with your filing schedule. On the
      first real parcel: the order shows fulfilled with its tracking, the
      buyer got one shipping email, and the order status page shows USPS's
      live status.

**To close the shop again** at any point: remove the two Production values in
Vercel and redeploy — `/order` goes back to "Opening soon". Don't use Vercel's
Instant Rollback for this: it leaves both values in place, and until a
deployment is promoted again, nothing merged to `main` reaches the site.

## E. Troubleshooting

Logs: Vercel → project → Logs, filter to Production or Preview, search
`[order]`. Hobby keeps an hour of logs, Pro a day — read them straight after
reproducing the problem.

"We couldn’t load the bottles" shows only while no list is cached: on first
setup, or just after a sell-out has cleared the cache. Once the shop has shown
its bottles, the same failures usually leave the last list on `/order` and log
the same line on every view instead.

| What you see                                                | Log line                                                                   | Cause and fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Opening soon" after adding the values                      | none                                                                       | A value is missing in this environment, its name is misspelt or prefixed (`NEXT_PUBLIC_…`), or there was no redeploy. Fix it, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Same                                                        | `[order] SHOPIFY_STORE_DOMAIN "…" is not a <handle>.myshopify.com address` | heirloomscents.com or another address was pasted. Use `<handle>.myshopify.com` from Settings → Domains, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Same                                                        | `… (not a web address — check the two values aren't swapped) …`            | The domain field holds an address with a path, such as the admin's address bar (`admin.shopify.com/store/…`): use `<handle>.myshopify.com` from Settings → Domains, redeploy. If it holds the token instead, the two values were swapped: swap them back, redeploy — and rotate the token, since it sat in a readable Config field                                                                                                                                                                                                                                                                                                        |
| Same                                                        | `[order] SHOPIFY_STOREFRONT_PRIVATE_TOKEN contains spaces or line breaks`  | The token was copied with extra characters. Copy it again (A18), replace it, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| "We couldn’t load the bottles"                              | `[order] Shopify OrderProducts → 401 …`                                    | The token is wrong or revoked. Copy it again (A18), replace it in Vercel, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Same                                                        | `… → errors: ACCESS_DENIED`                                                | A permission is unticked (A17)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Same                                                        | `… → 402`                                                                  | The store is frozen — an unpaid Shopify bill or an ended trial. Pay it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Same                                                        | `… → 423` or `… → 403`                                                     | Shopify has made the store unavailable or flagged it. Contact Shopify Support                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Same, briefly                                               | `… → 430` or `… → errors: THROTTLED`                                       | Shopify's bot protection or rate limit. Usually passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Same                                                        | `… → timed out after 10s` or `… → unreachable (…)`                         | Shopify didn't answer. Usually passes; check Shopify's status page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| "Nothing to order right now"                                | `[order] No products are published to this Headless storefront`            | Products aren't Active, or aren't ticked for the Headless storefront (A13, A19). Fix, wait five minutes, load `/order` twice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Same                                                        | `[order] N product(s) published, but none has a readable Size option`      | Every variant lacks a Size option like `50 mL` (A13). The log also lists them under "Not offered on /order"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A scent is missing                                          | `[order] Not offered on /order — no readable Size option …`                | That variant's Size isn't one bottle's size in digits (Stage 3): a set written as its parts (`50 mL + 50 mL`, `5 x 2 mL`, `2 mL each`), a range, a decimal comma, `½`, a spelled-out unit, a word stuck to the number (`Vol.50ml`), or words or a different size between the two units. The log line shows the Size value                                                                                                                                                                                                                                                                                                                 |
| Same                                                        | `[order] Shopify lists more than 50 products or 100 variants …`            | The page reads the first 50 products and 100 variants of each. A developer raises the limit in `storefront-queries.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| A scent shows the generic bottles photo                     | `[order] Shown with the generic picture — …`                               | It isn't on `/scents` and has no usable photo of its own in Shopify; the line names it and says why (A15). "no photo in Shopify": give it one. "its product's main one": in a product holding several scents, give this scent's variants their own photo; if its name ends in "— ‹option›", drop that option or name the scent in a Scent option. "shares its photo in Shopify with …": give each scent named its own photo, unless they are one scent split by another option, as above. "isn't on Shopify's CDN": upload the photo to Shopify again. If it is a `/scents` scent, its name in Shopify doesn't match: rename it (Stage 3) |
| A `/scents` scent is listed last, with a photo from Shopify | `[order] Not on /scents, so listed last, with a photo from Shopify: …`     | Its Scent value or product title doesn't match the `/scents` name, so the site treats it as new. Rename it in Shopify (Stage 3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A new scent's photo is cropped badly                        | none                                                                       | Photos are cropped to the bottles' wide shape. Upload a landscape photo with the bottle in the middle, give it to that scent's variants and remove the old one (A15). After five minutes, load `/order` twice                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A price or "Sold out" lags Shopify                          | none, if it clears within five minutes                                     | The list is cached for five minutes. Wait, then load `/order` twice. Checkout always charges the live price                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Same, for longer                                            | `[order] Shopify OrderProducts → …`                                        | The refresh is failing, so the last list keeps showing. Find the rest of the line in the rows above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Add to cart says "We couldn’t update your cart"             | `[order] Cart change failed: …`                                            | Read the rest of the line. Usually the checkout permissions (A17), or a passing Shopify outage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Same                                                        | `[order] Shopify cart codes: …`                                            | Shopify refused for a reason the site has no wording for; the code names it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| "We couldn’t load your cart"                                | `[order] Cart read failed: …`                                              | Shopify didn't return the cart. The bottles still show; usually passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| "We couldn’t open checkout"                                 | `[order] Refused a checkout URL on …`                                      | heirloomscents.com or www is connected to Shopify as the primary domain. Make the checkout subdomain or the myshopify address primary (A40)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Same                                                        | `[order] Checkout failed: …`                                               | Shopify refused or timed out. Try again, then read the line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Checkout shows Shopify's password page                      | none                                                                       | The store is still private (G5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Certificate warning on checkout                             | none                                                                       | The checkout subdomain's certificate is still pending. Use the myshopify address as primary until it is ready (A40)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Order emails from `store+…@shopifyemail.com`                | none                                                                       | Domain authentication or DMARC is missing (A32, A36)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Orders arrive without payment                               | none                                                                       | Test mode is still on (G10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| No PayPal at checkout                                       | none                                                                       | Managed tax mode (A7), or PayPal Wallet is off (A12). Venmo shows only in the Venmo app's browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| No shipping rate for a state you do ship to                 | none                                                                       | That state is unticked in the zone (A24)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| "This page has been updated" on `/order`                    | none                                                                       | The tab was open across a deploy. Reload                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| —                                                           | `[order] Shopify served Storefront API …, not 2026-10`                     | The pinned API version has retired. The developer updates it (see "Later")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Later

- **A new scent or size** needs nothing on the site: add it in Shopify by the
  rules in Stage 3, with a photo (A15). It appears on `/order` within five
  minutes, with that photo. To add it to `/scents` too — its notes, and the
  site's own photograph on `/order` — a developer adds it to the site.
- **The Storefront API version** is pinned at `2026-10`, which Shopify serves
  until **2027-10-16**. Before then, a developer changes
  `STOREFRONT_API_VERSION` in `src/features/order/lib/storefront-queries.ts`,
  re-checks the queries and runs the test suite. After that date Shopify
  answers with the oldest version it still supports — newer than 2026-10 —
  and the log line above appears.
- **Instant catalog updates** (a Shopify webhook) are not set up; the
  five-minute refresh makes them unnecessary.
- **Discount codes** are typed at Shopify's checkout. The site does not carry
  a discount link's code into the cart.

## Sources

Checked 2026-12-07. Shopify: <https://www.shopify.com/pricing>,
<https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/manage-headless-channels>,
<https://shopify.dev/docs/api/usage/access-scopes>,
<https://shopify.dev/docs/api/usage/versioning>,
<https://shopify.dev/docs/storefronts/hydrogen/deploy/go-live.md>,
<https://help.shopify.com/en/manual/domains/add-a-domain/connecting-domains/connect-subdomain>,
<https://help.shopify.com/en/manual/domains/ssl>,
<https://help.shopify.com/en/manual/taxes/us/managed-sales-tax>,
<https://help.shopify.com/en/manual/payments/shopify-payments/testing-shopify-payments>,
<https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-your-email>,
<https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/shipping-labels/shipping-carriers/usps>,
<https://help.shopify.com/en/manual/checkout-settings/add-to-cart-limit>,
<https://shopify.dev/changelog/new-unlisted-product-status>,
<https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/cart/cart-warnings>,
<https://shopify.dev/docs/api/storefront/latest/objects/ProductVariant>,
<https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/shipping-labels/shipping-carriers/fedex>,
<https://help.shopify.com/en/manual/fulfillment/fulfilling-orders/single-fulfillment>,
<https://help.shopify.com/en/manual/checkout-settings/order-processing>,
<https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/return-rules>,
<https://help.shopify.com/en/manual/fulfillment/managing-orders/returns/creating-returns>,
<https://help.shopify.com/en/manual/online-sales-channels/shop/eligibility/prohibited-products>,
<https://help.shopify.com/en/manual/compliance/legal/shipping-dangerous-goods>,
<https://help.shopify.com/en/manual/your-account/manage-billing/offers>,
<https://changelog.shopify.com/posts/buy-shipping-labels-automatically-with-shopify-flow>
(checked 2026-12-08). USPS:
Publication 52 (PI 3A, §§223, 323, 325, 329, 336, 612), Notice 123,
<https://tools.usps.com/schedule-pickup-steps.htm>,
<https://news.usps.com/2025/12/03/when-it-comes-to-shipping-this-item-these-precautions-make-scents/>.
Texas: <https://comptroller.texas.gov/taxes/permit/>. Vercel:
<https://vercel.com/docs/environment-variables>,
<https://vercel.com/docs/environment-variables/sensitive-environment-variables>,
<https://vercel.com/docs/domains/managing-dns-records>,
<https://vercel.com/docs/plans/hobby>, <https://vercel.com/legal/terms>,
<https://vercel.com/docs/instant-rollback> (checked 2026-12-08).
Google: <https://knowledge.workspace.google.com/admin/security/set-up-spf>.
