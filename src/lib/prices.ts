import data from "@/data/prices.json";

export type PriceRow = { year: number; n: number; price: number; km: number };
type Entry = { ads: number | null; median: string | null; rows: PriceRow[] };

/** Prices by year (scripts/build-catalog.mjs). Server components only: the file must not end up in the browser bundle. */
export const pricesOf = (slug: string): Entry | undefined => (data as Record<string, Entry>)[slug];
