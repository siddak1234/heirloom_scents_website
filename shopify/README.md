# Files to upload to Shopify

Nothing here is used by the website itself. These are uploaded to the Shopify
admin during setup — see `docs/SHOPIFY.md`, step A20.

## hydrogen-redirect-theme.zip

Shopify's own redirect theme, for a store whose storefront is somewhere else.
Published as the Online Store's theme, it sends anyone who lands on the
Shopify storefront — including "Continue shopping" on the thank-you page after
an order — to the same path on heirloomscents.com. It keeps Shopify's
bot-protection checkpoint working, and tells search engines not to index the
Shopify storefront. (It also forwards a discount link's code as `?discount=`;
the website doesn't apply it, so buyers type codes at checkout.)

- **Source:** <https://github.com/Shopify/hydrogen-redirect-theme>, commit
  `1aa35ac` (2025-12-05). MIT licence: `LICENSE-hydrogen-redirect-theme.md`.
- **Repackaged, not changed.** GitHub's download wraps everything in a
  top-level folder; Shopify expects `layout/theme.liquid` at the top of the
  ZIP. This ZIP holds the theme's `assets`, `config`, `layout`, `sections`,
  `snippets` and `templates` folders at its top level, byte-for-byte as
  published, and nothing else.
- **Install:** Online Store → Themes → Add theme → Upload zip file →
  Customize → Theme settings → Storefront → **Hostname** =
  `heirloomscents.com` (no `https://`) → Publish.
- **Custom redirects:** leave empty. Its rules rewrite path prefixes, so a
  rule for `/products` would send `/products/x` to a page that doesn't exist.
  The website itself sends `/products/…`, `/collections/…` and `/cart` to
  `/order` (`next.config.ts`).
