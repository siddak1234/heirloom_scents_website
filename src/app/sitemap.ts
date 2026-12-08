import type { MetadataRoute } from "next";
import { SITE } from "@/content/site";
import { isShopConfigured } from "@/features/order/lib/config";

const ROUTES = ["", "/scents", "/experience", "/events", "/about", "/booking"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  // /order joins once the shop can take an order; until then it shows "Opening
  // soon" and asks not to be indexed. Built at deploy time, so the deployment
  // that adds the Shopify values in Vercel also adds the page here.
  const routes = isShopConfigured() ? [...ROUTES, "/order"] : ROUTES;
  return routes.map((route) => ({
    url: `${SITE.url}${route}`,
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority: route === "" ? 1 : 0.8,
  }));
}
