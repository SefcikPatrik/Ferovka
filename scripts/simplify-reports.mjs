// Build step: shorter reports (user, 2026-12-22: "na webe je príliš veľa textu"). What a buyer decides by stays visible;
// the method, sources and reading notes move into one closed <details> at the end, so nothing is lost.
// Runs only on Vercel (VERCEL=1) or with SIMPLIFY_REPORTS=1, after strip-sections.mjs and before lock-reports.mjs –
// data/reports and public/reports in git stay as generated. Idempotent (<!-- fv-simple --> marker).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARK = "<!-- fv-simple -->";
const CSS = `<style id="fv-simple">
.fv-info { margin: 14px 0 0; border: 1px solid var(--border); border-radius: 16px; background: var(--surface); padding: 0 18px; }
.fv-info > summary { cursor: pointer; font-weight: 600; padding: 14px 0; }
.fv-info[open] { padding-bottom: 10px; }
.fv-info h3 { margin: 16px 0 4px; font-size: 15px; }
.fv-info p { color: var(--text-2); font-size: 14px; }
#fv-method { margin-top: 36px; }
</style>`;

/** A section = its <h2> up to the next <h2>, the price-trend block, <footer> or the end of main. */
function cutSection(html, title) {
  const start = html.search(new RegExp(`<h2>${title}`));
  if (start < 0) return [html, ""];
  const rest = html.slice(start + 4);
  const len = rest.search(/<h2|<!-- price-trend:start|<\/section>|<footer|<details class="fv-info"|<\/main>/);
  const end = start + 4 + (len < 0 ? rest.length : len);
  return [html.slice(0, start) + html.slice(end), html.slice(start, end)];
}

const EXPLAIN = /<div class="explain">([\s\S]*?)<\/div>/;
const dropLead = (html, title, lead = "") =>
  html.replace(new RegExp(`(<h2>${title}[^<]*</h2>)\\s*<p class="section-lead">[\\s\\S]*?</p>`), (_, h) => h + (lead ? `\n<p class="section-lead">${lead}</p>` : ""));

const plain = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** One offer card: bullets that only repeat the facts line or the computed discount are left out. */
export function simplifyCard(card) {
  const facts = plain(/<div class="facts">([\s\S]*?)<\/div>/.exec(card)?.[1] ?? "").toLowerCase();
  const year = /^\d{4}/.exec(facts)?.[0];
  const known = facts.split(" · ");
  const gearbox = known.some((f) => /^(automat|manuál)/.test(f));
  const dealer = known.includes("predajca/firma");
  const repeats = (part) => {
    const p = part.trim().toLowerCase();
    return (
      (year && new RegExp(`^(\\d{1,2}/)?${year}$`).test(p)) ||
      (/ km/.test(facts) && /^\d[\d ,.]*( tis\.)? km$/.test(p)) ||
      (gearbox && /^(\d+-st\. )?(automat|manuál)$/.test(p) && known.some((f) => f.startsWith(p.replace(/^\d+-st\. /, "")))) ||
      known.includes(p)
    );
  };
  return card
    .replace(/<li class="(pro|con)">([\s\S]*?)<\/li>/g, (li, cls, body) => {
      const t = plain(body);
      if (cls === "pro" && /^(cena )?~ ?\d+([.,]\d+)? % pod (férovou cenou|trhom)$/i.test(t)) return "";
      if (cls === "con" && dealer && /^(predáva |predajca – )?(autobazár|firma)$/i.test(t)) return "";
      if (cls !== "pro" || /</.test(body)) return li;
      // split at ", " outside brackets ("101,3 tis. km" and "(36,8 kWh, SoH)" stay whole)
      const parts = body.split(/, (?![^(]*\))/);
      const kept = parts.filter((p) => !repeats(p));
      if (!kept.length) return "";
      if (kept.length === parts.length) return li;
      const s = kept.join(", ");
      return `<li class="pro">${s[0].toUpperCase()}${s.slice(1)}</li>`;
    })
    .replace(/<ul class="pc">\s*<\/ul>/, "")
    .replace(/(<span class="mid good">[+-]?\d+)\.(\d) %/, "$1,$2 %");
}

/** The report with short leads and one "how we calculate" block. Exported for tests. */
export function simplifyReport(html) {
  if (html.includes(MARK) || !/<footer>/.test(html)) return html;
  let out = html;
  const info = []; // [heading, html] for the closing details

  // lead: scope + date; the counts are in the numbers right below it
  const lead = /<p class="lead">([\s\S]*?)<\/p>/.exec(out);
  if (lead) {
    const t = lead[1].replace(/\s+/g, " ").trim();
    const m = /^Analýza aktuálnych inzerátov (.+?)\s+(?:na|z) (?:auto\.bazos\.sk|bazoši)/.exec(t);
    const date = /\((\d{1,2}\. ?\d{1,2}\. ?\d{4})\)/.exec(t)?.[1];
    if (m && date) {
      info.push(["Čo sme prešli", `<p>${lead[1].trim()}</p>`]);
      out = out.replace(lead[0], () => `<p class="lead">${m[1].replace(/[\s,]+$/, "")}. Ceny k ${date}.</p>`);
    }
  }

  let sec;
  [out, sec] = cutSection(out, "Odkiaľ sú dáta");
  if (EXPLAIN.test(sec)) info.push(["Odkiaľ sú dáta", EXPLAIN.exec(sec)[1]]);

  // price drivers: only the numbers, below the offers
  [out, sec] = cutSection(out, "Čo hýbe cenou");
  if (sec) {
    if (EXPLAIN.test(sec)) info.push(["Ako čítať férovú cenu", EXPLAIN.exec(sec)[1]]);
    const short = dropLead(sec.replace(EXPLAIN, ""), "Čo hýbe cenou").trimEnd() + "\n";
    const at = out.indexOf("<h2>Porovnanie motorov");
    out = at < 0 ? out.replace("<footer>", () => short + "<footer>") : out.slice(0, at) + short + out.slice(at);
  }

  out = dropLead(out, "Odporúčané ponuky");
  out = out.replace(/<article class="card">[\s\S]*?<\/article>/g, simplifyCard);
  out = out.replace(/<div class="subhead">[^<]*<\/div>\s*<div class="cards">\s*<\/div>/g, ""); // a heading without offers
  out = dropLead(out, "Cena vs\\. nájazd", "Čím nižšie je bod, tým je auto lacnejšie. Krúžok = odporúčaná ponuka.");
  out = out.replace("<h2>Cena vs. nájazd: celý trh na jednom grafe</h2>", "<h2>Cena a nájazd</h2>");
  out = dropLead(out, "Porovnanie motorov");
  out = dropLead(out, "Kompletný rebríček");

  out = out.replace(/<!-- price-trend:start -->[\s\S]*?<!-- price-trend:end -->/, (t) => {
    if (EXPLAIN.test(t)) info.push(["Vývoj cien", EXPLAIN.exec(t)[1]]);
    return dropLead(t.replace(EXPLAIN, "").replace(/<p class="section-lead" style="font-size:13px">[\s\S]*?<\/p>/, ""), "Vývoj cien v čase", "Medián cien áut v ponuke.");
  });

  // engines: the recommendation stays, the background is one click away
  out = out.replace(/(<h2>Porovnanie motorov<\/h2>[\s\S]*?)<div class="explain">([\s\S]*?)<\/div>/, (all, before, body) => {
    if (/<h2/.test(before.slice(4)) || /<(ul|ol|div|table)\b/.test(body)) return all;
    const ps = body.match(/<p>[\s\S]*?<\/p>/g) ?? [];
    const main = ps.findIndex((p) => /Ktorý motor/.test(p));
    if (ps.length < 2 || main < 0) return all;
    return `${before}<div class="explain">\n  ${ps[main]}\n</div>\n<details class="fv-info"><summary>Viac o modeli</summary>${ps.filter((_, i) => i !== main).join("\n")}</details>`;
  });

  out = out.replace(/<footer>([\s\S]*?)<\/footer>/, (_, body) => {
    const model = body.slice(Math.max(0, body.indexOf("Model:"))).replace(/<br\s*\/?>/g, " ").trim();
    info.push(["Výpočet", `<p>${model}</p>`]);
    const blocks = info.map(([h, b]) => `<h3>${h}</h3>${b.trim()}`).join("\n");
    return `<details class="fv-info" id="fv-method"><summary>Ako počítame férovú cenu</summary>\n${blocks}\n</details>\n<footer>Údaje sú z inzerátov a môžu obsahovať chyby. Pred kúpou si auto over.</footer>`;
  });
  return out.replace("</head>", () => `${MARK}${CSS}\n</head>`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (process.env.VERCEL !== "1" && process.env.SIMPLIFY_REPORTS !== "1") {
    console.log("simplify-reports: skipped (not a Vercel build; set SIMPLIFY_REPORTS=1 to force)");
    process.exit(0);
  }
  const dir = process.env.SIMPLIFY_DIR || path.join(root, "public/reports");
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const p = path.join(dir, f);
    const html = fs.readFileSync(p, "utf8");
    const out = simplifyReport(html);
    if (out !== html) (fs.writeFileSync(p, out), n++);
  }
  console.log(`simplify-reports: ${n} reports shortened`);
}
