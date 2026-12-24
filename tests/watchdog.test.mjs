import assert from "node:assert/strict";
import test from "node:test";
import { priceRows } from "../scripts/price-rows.mjs";
import { problems } from "../scripts/watchdog.mjs";

const now = Date.parse("2026-12-24T13:00:00Z");
const map = (d, n = 279) => ({ status: 200, text: `<lastmod>${d}</lastmod>`.repeat(n) });
const ok = { home: { status: 200, text: "OverAuto" }, report: { status: 200, text: "const DATA = [{}]" }, now };

test("watchdog reports an outage and stale analyses", () => {
  assert.deepEqual(problems({ ...ok, sitemap: map("2026-12-23") }), []);
  assert.match(problems({ ...ok, sitemap: map("2026-12-19") })[0], /nočná obnova/);
  assert.equal(problems({ ...ok, home: { status: 500, text: "" }, sitemap: map("2026-12-23") }).length, 1);
  assert.equal(problems({ ...ok, sitemap: { status: 404, text: "" } }).length, 2);
});

test("prices by year: medians, newest first, thin years left out", () => {
  const car = (year, price_gross, km) => ({ year, price_gross, km });
  const cars = [1, 2, 3, 4, 5].flatMap((i) => [car(2019, i * 1000, i * 10000), car(2020, 9000 + i * 1000, 20000)]).concat(car(2021, 1, 1));
  assert.deepEqual(priceRows(`const DATA = ${JSON.stringify(cars)};`), [
    { year: 2020, n: 5, price: 12000, km: 20000 },
    { year: 2019, n: 5, price: 3000, km: 30000 },
  ]);
  assert.deepEqual(priceRows("<html></html>"), []);
});
