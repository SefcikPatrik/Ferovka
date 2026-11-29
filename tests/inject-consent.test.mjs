import test from "node:test";
import assert from "node:assert/strict";
import { injectConsent } from "../scripts/inject-consent.mjs";

test("the consent block is one closed <script>: the rest of the report stays outside it", () => {
  const html = `<html><head><title>R</title></head><body><table id="tbl"></table><script defer src="/analytics.js"></script></body></html>`;
  const out = injectConsent(html, "abc");
  const start = out.indexOf("<!-- cookie-consent -->"), end = out.indexOf("<!-- /cookie-consent -->");
  const block = out.slice(start, end);
  // an HTML parser ends a script at the first "</script" – only the final one may be there
  assert.equal(block.match(/<\/script/gi).length, 1);
  assert.ok(block.endsWith("</script>"));
  assert.ok(out.includes("<title>R</title>") && out.includes('<table id="tbl">'));
  assert.equal(injectConsent(out, "abc"), out, "idempotent");
  assert.ok(out.includes('<script data-cookieconsent="ignore" defer src="/analytics.js">'));
  // the document.write argument is a valid JS string that produces the Cookiebot tag
  const arg = block.match(/document\.write\((".*?")\);<\/script>$/)[1];
  assert.match(JSON.parse(arg), /^<script id="Cookiebot" [^>]*data-cbid="abc"[^>]*><\/script>$/);
});
