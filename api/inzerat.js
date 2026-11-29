// Vercel Function: GET /api/inzerat?url=<ad address> – is this ad in one of our analyses, and how does its price compare?
// Reads the index from scripts/build-listings.mjs. The fair price of an ad from a premium analysis is returned only
// with the same access as the analysis itself (api/report.js): free analysis, promo (allFreeUntil) or a paid account.
import fs from "node:fs";
import path from "node:path";
import { currentUser, hasAccess } from "./_auth.js";
import { adKey, shardOf } from "./_listings.js";

const ACCESS = JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/data/access.json"), "utf8"));
const FREE = new Set(ACCESS.free);
const allFree = () => Boolean(ACCESS.allFreeUntil && Date.parse(ACCESS.allFreeUntil) > Date.now());
const DIR = path.join(process.cwd(), "private/listings");
const meta = () => JSON.parse(fs.readFileSync(path.join(DIR, "meta.json"), "utf8"));

export default function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const key = adKey(req.query.url);
  if (!key) return res.status(400).json({ error: "unsupported", message: "Podporujeme odkazy z bazoša, autobazar.eu a bazar.sk." });
  let idx;
  let info;
  try {
    info = meta();
    idx = JSON.parse(fs.readFileSync(path.join(DIR, `${shardOf(key)}.json`), "utf8"));
  } catch {
    idx = {};
    info = info ?? { names: {} };
  }
  const hits = idx[key] ?? [];
  if (!hits.length) return res.status(200).json({ found: false, key });
  const paid = hasAccess(currentUser(req));
  const results = hits.map((h) => {
    const open = FREE.has(h.s) || allFree() || paid;
    const ad = { title: h.t, url: h.u, price: h.p, year: h.y, km: h.k, engine: h.e, trim: h.tr };
    return {
      slug: h.s,
      name: info.names[h.s]?.name ?? h.s,
      date: info.names[h.s]?.date ?? null,
      locked: !open,
      ad: open ? { ...ad, fair: h.f, discount: h.d, verdict: h.v, pick: h.pk, flags: h.fl } : ad,
    };
  });
  return res.status(200).json({ found: true, key, results });
}
