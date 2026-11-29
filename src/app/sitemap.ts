import type { MetadataRoute } from "next";
import { reports } from "@/lib/reports";

export const dynamic = "force-static";

const BASE = "https://overauto.eu";

/** sitemap.xml – the home page and every analysis page (the report HTML itself has a canonical link to its page). */
export default function sitemap(): MetadataRoute.Sitemap {
  const newest = reports.map((r) => r.date).sort().at(-1);
  return [
    { url: `${BASE}/`, lastModified: newest, changeFrequency: "daily", priority: 1 },
    ...reports.map((r) => ({
      url: `${BASE}/analyza/${r.slug}/`,
      lastModified: r.date,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
