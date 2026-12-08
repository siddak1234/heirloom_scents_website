import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,

  /*
   * Shopify's own links point at Shopify-shaped paths — product and collection
   * pages, the cart — in order emails, the Shop app and search listings. Its
   * redirect theme (shopify/README.md) sends anyone who lands on the Shopify
   * storefront to the same path here, where none of those pages exist. The
   * order page is where all of them belong. Temporary (307), so nothing caches
   * them for good.
   */
  redirects() {
    return [
      { source: "/products/:path*", destination: "/order", permanent: false },
      { source: "/collections/:path*", destination: "/order", permanent: false },
      { source: "/cart", destination: "/order", permanent: false },
    ];
  },
};

export default nextConfig;
