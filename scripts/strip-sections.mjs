// Build step: removes report sections the site does not show (user, 2026-11-25: "Na čo si dať pozor" interests nobody).
// A section = its <h2> heading + the following <div class="warn"> block (up to its matching </div>).
// Runs only on Vercel (VERCEL=1) or with STRIP_SECTIONS=1, before lock-reports.mjs, so the generated reports in
// data/reports and the publish flow stay untouched; every deploy strips the current reports again.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HEADINGS = ["Na čo si dať pozor"];

/** The html without the given sections (heading + the next div.warn). Exported for tests. */
export function stripSections(html, headings = HEADINGS) {
  let out = html;
  for (const h of headings) {
    for (;;) {
      const start = out.indexOf(`<h2>${h}</h2>`);
      if (start < 0) break;
      const div = out.indexOf('<div class="warn">', start);
      if (div < 0 || out.slice(start, div).replace(/<h2>[^<]*<\/h2>/, "").trim()) {
        out = out.slice(0, start) + out.slice(start + `<h2>${h}</h2>`.length); // heading without its block
        continue;
      }
      const re = /<\/?div\b/g;
      re.lastIndex = div;
      let depth = 0;
      let end = -1;
      for (let m; (m = re.exec(out)); ) {
        depth += m[0] === "<div" ? 1 : -1;
        if (depth === 0) {
          end = out.indexOf(">", m.index) + 1;
          break;
        }
      }
      if (end <= 0) break;
      out = out.slice(0, start) + out.slice(end).replace(/^\s*\n/, "\n");
    }
    // the same topic as a bold sub-heading paragraph + its list inside another section (e.g. BMW M340i)
    out = out.replace(new RegExp(`<p><b>${h}\\.?</b></p>\\s*<ul>[\\s\\S]*?</ul>\\s*`, "g"), "");
    // references to the removed section, e.g. "(pozri Na čo si dať pozor)" in an offer card
    out = out.replace(new RegExp(`\\s*\\(pozri ${h}\\)`, "g"), "");
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.env.VERCEL !== "1" && process.env.STRIP_SECTIONS !== "1") {
    console.log("strip-sections: skipped (not a Vercel build; set STRIP_SECTIONS=1 to force)");
    process.exit(0);
  }
  const dir = path.join(root, "public/reports");
  let changed = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const p = path.join(dir, f);
    const html = fs.readFileSync(p, "utf8");
    const out = stripSections(html);
    if (out !== html) {
      fs.writeFileSync(p, out);
      changed++;
    }
  }
  console.log(`strip-sections: removed "${HEADINGS.join('", "')}" from ${changed} reports`);
}
