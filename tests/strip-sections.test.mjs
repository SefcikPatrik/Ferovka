import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stripSections } from "../scripts/strip-sections.mjs";

test("'Na čo si dať pozor' disappears with its block, the rest of the page stays", () => {
  const html = `<h2>Odporúčané</h2><p>(pozri Na čo si dať pozor) x</p><h2>Na čo si dať pozor</h2>
<div class="warn"><div><b>A</b></div><ul><li>b</li></ul></div>
<h2>Kompletný rebríček</h2><p><b>Na čo si dať pozor.</b></p><ul><li>c</li></ul><p>end</p>`;
  const out = stripSections(html);
  assert.ok(!out.includes("Na čo si dať pozor"));
  assert.ok(out.includes("<h2>Kompletný rebríček</h2>") && out.includes("<p>end</p>") && out.includes("<h2>Odporúčané</h2>"));
  assert.equal((out.match(/<div/g) || []).length, (out.match(/<\/div>/g) || []).length);
});

test("every published report loses the section and keeps balanced divs", () => {
  const dir = new URL("../public/reports/", import.meta.url);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const out = stripSections(fs.readFileSync(new URL(f, dir), "utf8"));
    assert.ok(!out.includes("Na čo si dať pozor"), f);
    assert.equal((out.match(/<div\b/g) || []).length, (out.match(/<\/div>/g) || []).length, f);
  }
});
