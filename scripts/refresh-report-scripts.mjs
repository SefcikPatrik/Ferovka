// Build step: puts the current scripts/report-filters.js and report-map.js into every report, so a change
// of the filter bar reaches all reports on the next deploy without re-syncing them from data/reports.
// Runs only on Vercel (VERCEL=1) or with REFRESH_REPORT_SCRIPTS=1, before lock-reports.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILTERS_JS = fs.readFileSync(path.join(root, "scripts/report-filters.js"), "utf8");
const MAP_JS = fs.readFileSync(path.join(root, "scripts/report-map.js"), "utf8");

/** The report with its filter script replaced by the current one (reports without it stay as they are). */
export function refreshScripts(html, js = FILTERS_JS, map = MAP_JS) {
  return html
    .replace(/<script id="ferovka-map">[\s\S]*?<\/script>/, () => `<script id="ferovka-map">${map}</script>`)
    .replace(/<script id="ferovka-filters">[\s\S]*?<\/script>/, () => `<script id="ferovka-filters">${js}</script>`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.env.VERCEL !== "1" && process.env.REFRESH_REPORT_SCRIPTS !== "1") {
    console.log("refresh-report-scripts: skipped (not a Vercel build; set REFRESH_REPORT_SCRIPTS=1 to force)");
    process.exit(0);
  }
  const dir = path.join(root, "public/reports");
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const p = path.join(dir, f);
    const html = fs.readFileSync(p, "utf8");
    const out = refreshScripts(html);
    if (out !== html) (fs.writeFileSync(p, out), n++);
  }
  console.log(`refresh-report-scripts: filter script updated in ${n} reports`);
}
