import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { refreshScripts } from "../scripts/refresh-report-scripts.mjs";

test("the filter script in a report is replaced by the current one, the rest stays", () => {
  const html = `<p>a</p><script id="ferovka-filters">old()</script><script>keep()</script>`;
  assert.equal(refreshScripts(html, "new($&)"), `<p>a</p><script id="ferovka-filters">new($&)</script><script>keep()</script>`);
  assert.equal(refreshScripts("<p>x</p>", "new()"), "<p>x</p>");
});

test("the current filter script can be inlined (no closing script tag inside)", () => {
  const js = fs.readFileSync(new URL("../scripts/report-filters.js", import.meta.url), "utf8");
  assert.ok(!/<\/script[\s/>]/i.test(js));
});
