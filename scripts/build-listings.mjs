// Build step: the index of every rated ad (private/listings/<shard>.json) for "Je tvoj inzerát v našich analýzach?"
// on the home page (api/inzerat.js). Runs before lock-reports.mjs, while public/reports still holds every report.
// An ad listed on two portals is in the index under both ids.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { adKey, shardOf } from "../api/_listings.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportsDir = path.join(root, "public/reports");
const outDir = path.join(root, "private/listings");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "src/data/reports.json"), "utf8"));
const names = Object.fromEntries(catalog.map((r) => [r.slug, { name: r.name, date: r.date }]));

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const shards = {};
let ads = 0;
const DATA_LINE = /^const DATA = (.*);\s*$/m;
for (const file of fs.readdirSync(reportsDir).filter((f) => f.endsWith("-analyza.html"))) {
  const slug = file.replace(/-analyza\.html$/, "");
  const m = DATA_LINE.exec(fs.readFileSync(path.join(reportsDir, file), "utf8"));
  if (!m || !names[slug]) continue;
  for (const d of JSON.parse(m[1])) {
    const entry = {
      s: slug, t: d.title, u: d.url, p: d.price_gross, f: d.fair_price, d: d.discount_pct, v: d.verdict,
      y: d.year, k: d.km, e: d.eg, tr: d.trim ?? null, pk: d.pick ?? null, fl: (d.flags ?? []).filter((x) => !x.startsWith("prevodovka")),
    };
    const keys = new Set([d.id, ...(d.also_listed ?? []).map((a) => a.id), adKey(d.url), ...(d.also_listed ?? []).map((a) => adKey(a.url))]);
    for (const k of keys) {
      if (!k) continue;
      ((shards[shardOf(k)] ??= {})[k] ??= []).push(entry); // the same ad can be in two analyses (Ceed and Ceed SW)
    }
    ads++;
  }
}
for (const [s, idx] of Object.entries(shards)) fs.writeFileSync(path.join(outDir, `${s}.json`), JSON.stringify(idx));
fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({ built: new Date().toISOString(), ads, names }));
console.log(`build-listings: ${ads} ads in ${Object.keys(shards).length} shards`);
