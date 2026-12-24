const median = (v) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** [{ year, n, price, km }] newest first – years with at least 5 cars, from the DATA array of a report. */
export function priceRows(html, min = 5, max = 12) {
  const m = /const DATA = (\[.*\]);/.exec(html);
  if (!m) return [];
  const years = new Map();
  for (const x of JSON.parse(m[1])) {
    if (!x.year || !x.price_gross || x.km == null) continue;
    if (!years.has(x.year)) years.set(x.year, []);
    years.get(x.year).push(x);
  }
  return [...years]
    .filter(([, xs]) => xs.length >= min)
    .sort((a, b) => b[0] - a[0])
    .slice(0, max)
    .map(([year, xs]) => ({
      year,
      n: xs.length,
      price: Math.round(median(xs.map((x) => x.price_gross)) / 100) * 100,
      km: Math.round(median(xs.map((x) => x.km)) / 1000) * 1000,
    }));
}
