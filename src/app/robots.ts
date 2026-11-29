import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** robots.txt – everything public is crawlable; the account page and the API are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/ucet/", "/api/"] }],
    sitemap: "https://overauto.eu/sitemap.xml",
    host: "https://overauto.eu",
  };
}
