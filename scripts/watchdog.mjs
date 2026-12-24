// Is the live site up and are the analyses fresh? Run by .github/workflows/watchdog.yml every day; when it fails, GitHub
// e-mails the owner – also when the home computer that does the nightly refresh is off and cannot report anything.
const BASE = process.env.BASE_URL || "https://overauto.eu";
const MAX_AGE_DAYS = 3;

export function problems({ home, sitemap, report, now = Date.now() }) {
  const out = [];
  if (home.status !== 200 || !/OverAuto/.test(home.text)) out.push(`úvodná stránka nefunguje (HTTP ${home.status})`);
  if (report.status !== 200 || !/const DATA = \[/.test(report.text)) out.push(`analýza Octavie sa neotvorí (HTTP ${report.status})`);
  const dates = [...sitemap.text.matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]).sort();
  if (dates.length < 200) out.push(`v mape webu je len ${dates.length} stránok`);
  const newest = dates.at(-1);
  const age = newest ? Math.floor((now - Date.parse(newest)) / 864e5) : Infinity;
  if (age > MAX_AGE_DAYS) out.push(`najnovšia analýza je z ${newest ?? "–"}, nočná obnova asi nebeží`);
  const old = dates.filter((d) => (now - Date.parse(d)) / 864e5 > 10).length;
  if (old > dates.length / 5) out.push(`${old} analýz je starších ako 10 dní`);
  return out;
}

const get = async (path) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + path, { signal: AbortSignal.timeout(30000) });
      if (r.status < 500 || i === 2) return { status: r.status, text: await r.text() };
    } catch (e) {
      if (i === 2) return { status: 0, text: String(e) };
    }
    await new Promise((ok) => setTimeout(ok, 10000));
  }
};

if (process.argv[1]?.endsWith("watchdog.mjs")) {
  const [home, sitemap, report] = await Promise.all(["/", "/sitemap.xml", "/reports/skoda-octavia-analyza.html"].map(get));
  const found = problems({ home, sitemap, report });
  for (const p of found) console.log(`::error::${p}`);
  console.log(found.length ? "PROBLÉM" : "Web je v poriadku.");
  process.exitCode = found.length ? 1 : 0;
}
