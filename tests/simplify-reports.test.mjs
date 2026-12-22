import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { simplifyCard, simplifyReport } from "../scripts/simplify-reports.mjs";
import { stripSections } from "../scripts/strip-sections.mjs";

const card = (li, facts = "2018 · 92 000 km · 1.0 MPI 44 kW · manuál · predajca/firma") =>
  `<article class="card"><div class="facts">${facts}</div><span class="mid good">+24.3 %</span><ul class="pc">${li}</ul></article>`;

test("card bullets that repeat the facts disappear, real information stays", () => {
  const out = simplifyCard(card('<li class="pro">2018, 1.0 MPI 44 kW, 5-dverové, 92 tis. km</li><li class="pro">~24 % pod férovou cenou</li><li class="pro">1. majiteľ, STK do 2028</li><li class="con">Predáva autobazár</li><li class="con">Vysoký nájazd</li>'));
  assert.match(out, /<li class="pro">5-dverové<\/li>/);
  assert.match(out, /1\. majiteľ, STK do 2028/);
  assert.match(out, /Vysoký nájazd/);
  assert.match(out, /\+24,3 %/);
  assert.doesNotMatch(out, /férovou cenou|Predáva autobazár|tis\. km/);
});

test("an unknown gearbox or a private seller is not hidden", () => {
  const out = simplifyCard(card('<li class="pro">automat, 2.0 TDI</li><li class="con">Predáva autobazár</li>', "2018 · 92 000 km · 2.0 TDI · prevodovka ? · neisté"));
  assert.match(out, /Automat/);
  assert.match(out, /Predáva autobazár/);
});

test("every published report keeps its data and working parts, with balanced markup", () => {
  const dir = new URL("../public/reports/", import.meta.url);
  const count = (s, re) => (s.match(re) || []).length;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const src = stripSections(fs.readFileSync(new URL(f, dir), "utf8"));
    const out = simplifyReport(src);
    for (const re of [/<article class="card/g, /<svg\b/g, /<table\b/g, /id="tbl"/g, /id="chartWrap"/g, /class="filters"/g, /^const DATA = .*$/gm])
      assert.equal(count(out, re), count(src, re), `${f} ${re}`);
    for (const tag of ["div", "details", "section", "ul", "p"]) assert.equal(count(out, new RegExp(`<${tag}\\b`, "g")), count(out, new RegExp(`</${tag}>`, "g")), `${f} <${tag}>`);
    assert.equal(count(out, /id="fv-method"/g), 1, f);
    assert.doesNotMatch(out, /<h2>Odkiaľ sú dáta/, f);
    assert.equal(count(out, /<h2>Čo hýbe cenou/g), 1, f);
    assert.equal(simplifyReport(out), out, `${f} twice`);
  }
});
