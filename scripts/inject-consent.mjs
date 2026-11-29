// Build step: puts the Cookiebot consent banner and the Google Consent Mode defaults at the top of <head> of every
// report (src/data/consent.json). Runs only on Vercel (VERCEL=1) or with INJECT_CONSENT=1, before lock-reports.mjs,
// so the reports in git stay as sync-reports.mjs writes them. Idempotent (<!-- cookie-consent --> block).
// Inside the iframe of /analyza/<slug>/ Cookiebot is not loaded: the parent page shows the banner and analytics.js
// in the iframe reports to the parent.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { cookiebotId, gcmDefaults } = JSON.parse(fs.readFileSync(path.join(root, "src/data/consent.json"), "utf8"));

// Google Consent Mode v2 defaults (from the Cookiebot setup); Cookiebot sends the update after the visitor's choice
export const GCM_DEFAULTS = gcmDefaults;

/** The report html with the consent block right after <head>. Exported for tests. */
export function injectConsent(html, id = cookiebotId) {
  let out = html.replace(/<!-- cookie-consent -->[\s\S]*?<!-- \/cookie-consent -->/g, "");
  if (!id) return out;
  // parser-inserted (document.write while <head> is parsed): a script appended later loads but never shows the banner
  const tag = `<script id="Cookiebot" src="https://consent.cookiebot.com/uc.js" data-cbid="${id}" data-blockingmode="manual" type="text/javascript"></script>`;
  // "<\/" in the page source keeps the HTML parser from ending the outer <script> early; JS reads it as "</"
  const loader = `if(window.parent===window)document.write(${JSON.stringify(tag).split("</").join("<\\/")});`;
  const block = `<!-- cookie-consent --><script data-cookieconsent="ignore">${GCM_DEFAULTS}${loader}</script><!-- /cookie-consent -->`;
  out = out.replace(/<head>/i, (m) => m + block);
  // our analytics follows the Cookiebot choice itself, Cookiebot must not hold it back
  return out.replace(/<script defer src="\/analytics/g, '<script data-cookieconsent="ignore" defer src="/analytics');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.env.VERCEL !== "1" && process.env.INJECT_CONSENT !== "1") {
    console.log("inject-consent: skipped (not a Vercel build; set INJECT_CONSENT=1 to force)");
    process.exit(0);
  }
  const dir = path.join(root, "public/reports");
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const p = path.join(dir, f);
    const html = fs.readFileSync(p, "utf8");
    const out = injectConsent(html);
    if (out !== html) (fs.writeFileSync(p, out), n++);
  }
  console.log(`inject-consent: Cookiebot ${cookiebotId ? "added to" : "removed from"} ${n} reports`);
}
