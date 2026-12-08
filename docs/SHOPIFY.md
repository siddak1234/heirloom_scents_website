# Shopify — setting up ordering

The website side of ordering is built and live. Until the two Shopify values
are in Vercel, `/order` shows **"Opening soon"** and makes no call to Shopify.
What is left is below, in two sections: **A. Shopify** (A1–A11) and
**B. Vercel** (B1–B4). Work through them in order; where a step needs one from
the other section, it says which.

Every step was checked on 2026-12-08 against the site's code, the live DNS and
Vercel project, and Shopify's and Vercel's own help pages (see Sources). Where
Shopify doesn't document a click path, the step names the setting without one.

Once live, prices, stock, "Sold out" and new scents — with their photos from
Shopify — reach `/order` within five minutes. The checkout always charges
Shopify's live price.

A printable copy of this page is `docs/SHOPIFY.pdf`; `npm run docs:pdf`
rebuilds it after an edit.

## A. Shopify

### A1. Store

- [ ] Sign up on the **Basic** plan.
- [ ] Turn on two-step authentication for your login — Shopify Payments
      requires it.
- [ ] Settings → General → Business details: store name and store address.
- [ ] Settings → Locations: make sure the default location is your ship-from
      address.

### A2. Payments

- [ ] Settings → Payments → activate **Shopify Payments** (business details
      and bank account).

### A3. Headless channel

- [ ] Install **Headless** from the Shopify App Store (free, made by Shopify)
      → **Create storefront**.
- [ ] Sales channels → Headless → your storefront → Manage API access →
      beside Storefront API, **Manage** → Storefront API permissions → edit.
      Allow these three, then **Save**:
  - product listings — `unauthenticated_read_product_listings`
  - read checkouts — `unauthenticated_read_checkouts`
  - write checkouts — `unauthenticated_write_checkouts`
- [ ] Same page → Credentials → copy the **private access token** into your
      password manager. It is the second Vercel value (B2). Never email or
      message it.
- [ ] Settings → Domains → copy the `….myshopify.com` address. It is the first
      Vercel value (B2).

### A4. Product

- [ ] Products → Add product → Variants → **+ Add options like size or
      color**:
  - option **Scent**, values exactly: Saffron Amber, Golden Vanilla, Midnight
    Vanilla, Velvet Coffee, Citrus Rose, Ivory Petals, Berry Cloud, Velvet
    Lychee Rose — only the ones you sell
  - option **Size**, e.g. `50 mL`
  - **Done** → **Save**
- [ ] Each variant: price, stock, inventory tracked, "Continue selling when out
      of stock" **off**.
- [ ] Photos: one per variant (see Photos, in C).
- [ ] Status **Active**.
- [ ] **Publishing** section → Adjust icon → include the Headless storefront →
      **Done** → **Save**.

### A5. Redirect theme

- [ ] Online Store → **Import theme** → Upload zip file →
      `shopify/hydrogen-redirect-theme.zip` from this repository.
- [ ] Customize → Theme settings → Storefront → **Hostname** =
      `heirloomscents.com` (no `https://`) → Save.
- [ ] **Publish** it.

### A6. Shipping

- [ ] Settings → Shipping and delivery → your shipping profile → the zone's
      menu → **Edit zone**: United States only, with Alaska, Hawaii, Puerto
      Rico, military (AA, AE, AP) and the territories unticked.
- [ ] **Add shipping option**: a name such as "USPS Ground Advantage", Rate
      type **Flat**, a price → **Done** → **Save**. Never Priority Mail or
      Express.

### A7. Taxes

- [ ] Settings → Taxes and duties → United States → Regional settings →
      **Add new state** → Texas → **Sales tax ID** = your Texas permit number
      → **Collect taxes**.

### A8. Policies

- [ ] Settings → Policies → Written policies: refund, privacy, terms of
      service, shipping, contact — save each. They are linked in the checkout
      footer automatically.

### A9. Checkout look and email

- [ ] Settings → Checkout → Configurations → **Edit** → Settings (gear):
      upload the HS logo; background `#f3f2f2`, text `#201f1d`, buttons and
      accent `#7d5411` (the site's own colours) → Save.
- [ ] Settings → Notifications → **Sender email**: your heirloomscents.com
      address → Save → authenticate the domain. Shopify shows CNAME records;
      add them in Vercel (B1).

### A10. Checkout domain — after B1

- [ ] Settings → Domains → **Connect existing domain** →
      `checkout.heirloomscents.com` → Next → follow the prompts. The
      certificate can take up to 48 hours.
- [ ] Once it shows Connected: click it → Type → **Change** → **Primary
      domain**.
- [ ] Never connect `heirloomscents.com` or `www` — the site refuses those
      checkout links.

### A11. Test, then launch

- [ ] Settings → Payments → Shopify Payments → Manage → **Enable test mode** →
      Save (possible only once Payments setup is complete).
- [ ] On the preview (B3): an order with test card `4242 4242 4242 4242`, any
      future expiry date, any 3-digit code and a two-word name. Then cancel it.
- [ ] Online Store → Private → Public → **Launch store**.
- [ ] Turn test mode **off**.

## B. Vercel

### B1. DNS records

Domains → heirloomscents.com → DNS Records — the list that holds your Google
MX record.

| Type  | Name                            | Value                                          | Why                                                                                        |
| ----- | ------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| CAA   | _(blank)_                       | `0 issue "ssl.com"`                            | Your domain has CAA records; Shopify needs this one too, or the checkout certificate fails |
| CAA   | _(blank)_                       | `0 issue "pki.goog; cansignhttpexchanges=yes"` | As above, exactly as Shopify lists it                                                      |
| CNAME | `checkout`                      | `shops.myshopify.com`                          | Checkout on your own address (A10)                                                         |
| TXT   | `shopify_verification_checkout` | as Shopify shows                               | Only if Shopify asks (A10)                                                                 |
| CNAME | as Shopify shows                | as Shopify shows                               | Email authentication (A9), copied exactly                                                  |
| TXT   | `_dmarc`                        | `v=DMARC1; p=none`                             | Shopify's default. None exists today; there must only be one                               |

- [ ] All of these added (the verification TXT only if Shopify asks).

### B2. Environment variables

Project **heirloom-scents-website** → Settings → Environment Variables.

| Name                               | Value                                     | Type   |
| ---------------------------------- | ----------------------------------------- | ------ |
| `SHOPIFY_STORE_DOMAIN`             | `….myshopify.com` (no `https://`, no `/`) | Config |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` | the private access token (A3)             | Secret |

- [ ] Both added for **Preview** first. Type the names exactly — never with a
      `NEXT_PUBLIC_` prefix, which would copy the token into the browser.

### B3. Preview test

- [ ] On GitHub, create a branch named `preview` from `main`. Vercel builds
      every branch as a Preview, with the Preview values. Open it from Vercel
      → Deployments once it shows **Ready**, and test `/order`, the cart and
      checkout (A11).

### B4. Go live

- [ ] Add the same two variables for **Production**.
- [ ] Deployments → the current production deployment → ⋯ → **Redeploy**.
      Vercel applies variable changes only to new deployments.
- [ ] heirloomscents.com/order lists your scents. Delete the `preview` branch.

## C. Reference

### Product rules

The site reads products straight from Shopify, so these rules matter (A4):

| Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | If it isn't followed                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status **Active** — not Draft, Unlisted or Archived                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Not shown. Unlisted products are left out of the list the site reads                                                                                                                                                 |
| Published to the **Headless storefront** (A4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Not shown                                                                                                                                                                                                            |
| An option named **Size** whose value is one bottle's size, written once in digits: `50 mL`, `1.7 oz`, `1/2 oz`, or both units side by side, `1.7 oz / 50 mL` (rounded ounces are fine). A set's Size is its total: `100 mL` for two 50 mL bottles. Written as its parts (`50 mL + 50 mL`, `2 x 50 mL`, `30/50 mL`, `2 mL each`) it isn't offered; written as one bottle (`Duo 50 mL`) the site can't tell, and counts one bottle. No ranges, decimal commas (`1,7 oz`), `½`, spelled-out units, or a word stuck to the number (`Vol.50ml`) | Not offered, and the log names it — the 16 fl oz limit can't be checked without it                                                                                                                                   |
| The scent named exactly as on `/scents`: an option named **Scent** (one product, a variant per scent), or the product's title (a product per scent). Case and spacing don't matter                                                                                                                                                                                                                                                                                                                                                         | Still offered, as a new scent: listed last, with its photo from Shopify or else the generic picture, and the log names it. Any option besides Scent and Size is added to the name, so rename such an option to Scent |
| Inventory tracked, "Continue selling when out of stock" off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Can oversell. Shopify trims or refuses an add only when stock is tracked                                                                                                                                             |

### Photos

`/order` shows the site's own photograph of each scent on `/scents`. A scent
the site doesn't list shows its photo from Shopify, cropped to the wide shape
of the other bottle photos (1024 × 572, about 16:9): upload it landscape, at
least 1200 px wide, with the bottle in the middle, and give it to the scent's
variants. A variant given no photo shows its product's main (first) one. The
site uses a photo only when it is plainly that scent's alone, and otherwise
shows the generic bottles picture:

- In a product holding several scents, the main photo is never used: Shopify
  shows it for any variant without a photo of its own. Put first a photo that
  is no one scent's, such as a group shot.
- In a product holding one scent — by its title, or with a single Scent value —
  the main photo stands for that scent when a variant has none, so make it a
  photo of that scent.
- A photo that two scents show is neither's.
- A product per scent with an option besides Size (a strength, say) reads as
  several scents, so neither its main photo nor one photo given to all its
  variants is used. Drop that option, or name the scent in an option called
  Scent: under a Scent option, the others don't count.

### Troubleshooting

Logs: Vercel → project → Logs, filter to Production or Preview, search
`[order]`. Vercel keeps runtime logs for a limited time, so read them straight
after reproducing the problem.

"We couldn’t load the bottles" shows only while no list is cached: on first
setup, or just after a sell-out has cleared the cache. Once the shop has shown
its bottles, the same failures usually leave the last list on `/order` and log
the same line on every view instead.

| What you see                                                | Log line                                                                   | Cause and fix                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Opening soon" after adding the values                      | none                                                                       | A value is missing in this environment, its name is misspelt or prefixed (`NEXT_PUBLIC_…`), or there was no redeploy (B2, B4). Fix it, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Same                                                        | `[order] SHOPIFY_STORE_DOMAIN "…" is not a <handle>.myshopify.com address` | heirloomscents.com or another address was pasted. Use the `….myshopify.com` address from Settings → Domains (A3), redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Same                                                        | `… (not a web address — check the two values aren't swapped) …`            | The domain field holds an address with a path, such as the admin's address bar (`admin.shopify.com/store/…`): use the `….myshopify.com` address from Settings → Domains, redeploy. If it holds the token instead, the two values were swapped: swap them back, redeploy — and rotate the token, since it sat in a readable Config field                                                                                                                                                                                                                               |
| Same                                                        | `[order] SHOPIFY_STOREFRONT_PRIVATE_TOKEN contains spaces or line breaks`  | The token was copied with extra characters. Copy it again (A3), replace it, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| "We couldn’t load the bottles"                              | `[order] Shopify OrderProducts → 401 …`                                    | The token is wrong or revoked. Copy it again (A3), replace it in Vercel, redeploy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Same                                                        | `… → errors: ACCESS_DENIED`                                                | A permission is unticked (A3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Same                                                        | `… → 402`                                                                  | The store is frozen — an unpaid Shopify bill. Pay it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Same                                                        | `… → 423` or `… → 403`                                                     | Shopify has made the store unavailable or flagged it. Contact Shopify Support                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Same, briefly                                               | `… → 430` or `… → errors: THROTTLED`                                       | Shopify's bot protection or rate limit. Usually passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Same                                                        | `… → timed out after 10s` or `… → unreachable (…)`                         | Shopify didn't answer. Usually passes; check Shopify's status page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| "Nothing to order right now"                                | `[order] No products are published to this Headless storefront`            | Products aren't Active, or aren't included in the Headless storefront (A4). Fix, wait five minutes, load `/order` twice                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Same                                                        | `[order] N product(s) published, but none has a readable Size option`      | Every variant lacks a Size option like `50 mL` (A4). The log also lists them under "Not offered on /order"                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A scent is missing                                          | `[order] Not offered on /order — no readable Size option …`                | That variant's Size isn't one bottle's size in digits (Product rules): a set written as its parts (`50 mL + 50 mL`, `5 x 2 mL`, `2 mL each`), a range, a decimal comma, `½`, a spelled-out unit, a word stuck to the number (`Vol.50ml`), or words or a different size between the two units. The log line shows the Size value                                                                                                                                                                                                                                       |
| Same                                                        | `[order] Shopify lists more than 50 products or 100 variants …`            | The page reads the first 50 products and 100 variants of each. A developer raises the limit in `storefront-queries.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A scent shows the generic bottles photo                     | `[order] Shown with the generic picture — …`                               | It isn't on `/scents` and has no usable photo of its own in Shopify; the line names it and says why (Photos). "no photo in Shopify": give it one. "its product's main one": in a product holding several scents, give this scent's variants their own photo; if its name ends in "— ‹option›", drop that option or name the scent in a Scent option. "shares its photo in Shopify with …": give each scent named its own photo. "isn't on Shopify's CDN": upload the photo to Shopify again. If it is a `/scents` scent, its name in Shopify doesn't match: rename it |
| A `/scents` scent is listed last, with a photo from Shopify | `[order] Not on /scents, so listed last, with a photo from Shopify: …`     | Its Scent value or product title doesn't match the `/scents` name, so the site treats it as new. Rename it in Shopify (Product rules)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A new scent's photo is cropped badly                        | none                                                                       | Photos are cropped to the bottles' wide shape. Upload a landscape photo with the bottle in the middle, give it to that scent's variants and remove the old one (Photos). After five minutes, load `/order` twice                                                                                                                                                                                                                                                                                                                                                      |
| A price or "Sold out" lags Shopify                          | none, if it clears within five minutes                                     | The list is cached for five minutes. Wait, then load `/order` twice. Checkout always charges the live price                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Same, for longer                                            | `[order] Shopify OrderProducts → …`                                        | The refresh is failing, so the last list keeps showing. Find the rest of the line in the rows above                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Add to cart says "We couldn’t update your cart"             | `[order] Cart change failed: …`                                            | Read the rest of the line. Usually the checkout permissions (A3), or a passing Shopify outage                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Same                                                        | `[order] Shopify cart codes: …`                                            | Shopify refused for a reason the site has no wording for; the code names it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| "We couldn’t load your cart"                                | `[order] Cart read failed: …`                                              | Shopify didn't return the cart. The bottles still show; usually passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| "We couldn’t open checkout"                                 | `[order] Refused a checkout URL on …`                                      | heirloomscents.com or www is connected to Shopify as the primary domain. Make the checkout subdomain primary (A10)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Same                                                        | `[order] Checkout failed: …`                                               | Shopify refused or timed out. Try again, then read the line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Certificate warning on checkout                             | none                                                                       | The checkout subdomain's certificate is still being issued, which can take up to 48 hours (A10). If it stays, check the CAA records (B1)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Order emails come from a shopifyemail.com address           | none                                                                       | The sender's domain isn't authenticated, or there's no DMARC record (A9, B1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Orders arrive without payment                               | none                                                                       | Test mode is still on (A11)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| No shipping rate for a state you do ship to                 | none                                                                       | That state is unticked in the zone (A6)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| "This page has been updated" on `/order`                    | none                                                                       | The tab was open across a deploy. Reload                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| —                                                           | `[order] Shopify served Storefront API …, not 2026-10`                     | The pinned API version has retired. A developer updates it (see Later)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### Rotating the token

If it leaks, or yearly:

1. Shopify: Sales channels → Headless → your storefront → Manage API access →
   beside Storefront API, **Manage** → Credentials → under "Rotate private
   access token", **Generate new token**. The old token stays valid until you
   delete it.
2. Vercel: replace `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` in Preview and
   Production. A Secret can't be read back, only replaced.
3. Redeploy both. Then, on `/order`, add a bottle and open the cart, and search
   Vercel's Logs for `[order]`. Nothing should appear but a "Not on /scents"
   line naming any scent `/scents` doesn't list.
4. Shopify: beside the old token, **Revoke** → **Delete token**. Deleting
   can't be undone.

Never delete the storefront itself — that invalidates every token.

### Later

- **The Storefront API version** is pinned at `2026-10`, which Shopify serves
  until **2027-10-16**. Before then, a developer changes
  `STOREFRONT_API_VERSION` in `src/features/order/lib/storefront-queries.ts`,
  re-checks the queries and runs the test suite.

### Sources

Checked 2026-12-08. Shopify:
<https://help.shopify.com/en/manual/payments/shopify-payments/setting-up-shopify-payments>,
<https://help.shopify.com/en/manual/payments/shopify-payments/testing-shopify-payments>,
<https://apps.shopify.com/headless>,
<https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/getting-started>,
<https://shopify.dev/docs/storefronts/headless/building-with-the-storefront-api/manage-headless-channels>,
<https://shopify.dev/docs/api/usage/access-scopes>,
<https://help.shopify.com/en/manual/products/variants/add-variants>,
<https://help.shopify.com/en/manual/products/product-status>,
<https://help.shopify.com/en/manual/online-store/themes/adding-themes>,
<https://help.shopify.com/en/manual/fulfillment/setup/shipping-rates/setting-up-shipping-rates>,
<https://help.shopify.com/en/manual/taxes/us/us-tax-setup>,
<https://help.shopify.com/en/manual/checkout-settings/refund-privacy-tos>,
<https://help.shopify.com/en/manual/checkout-settings/customize-checkout-configurations/checkout-style>,
<https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-your-email>,
<https://help.shopify.com/en/manual/domains/add-a-domain/connecting-domains/connect-subdomain>,
<https://help.shopify.com/en/manual/domains/domain-type/change-primary-domain>,
<https://help.shopify.com/en/manual/domains/ssl>,
<https://help.shopify.com/en/manual/online-store/themes/password-page>,
<https://help.shopify.com/en/manual/inventory-and-locations/locations/fulfillment>,
<https://shopify.dev/docs/api/storefront/latest/objects/ProductVariant>. Vercel:
<https://vercel.com/docs/environment-variables/sensitive-environment-variables>,
<https://vercel.com/docs/environment-variables/managing-environment-variables>,
<https://vercel.com/docs/domains/managing-dns-records>. The live DNS records,
the Vercel project's domains and the code's variable names were read directly
the same day.
