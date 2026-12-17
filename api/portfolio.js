// Private portfolio page at /portfolio (rewritten to this function) – only for the site owner.
// GET  /api/portfolio            → the app page (valid cookie) or the login page
// GET  /api/portfolio?q=data     → holdings + current quotes (Yahoo Finance chart API, ~15 min delayed)
// GET  /api/portfolio?q=chart&r= → portfolio value series for a range (today's units applied to past prices)
// POST {akcia:"prihlasenie", heslo} | {akcia:"odhlasenie"} | {akcia:"ulozit", holdings}
// The password is stored only as a scrypt hash in env PORTFOLIO_HESLO; the session cookie is an HMAC (AUTH_SECRET).
// Holdings live in the private Vercel Blob store (portfolio/holdings.json) – never in this public repository.
import crypto from "node:crypto";
import { get, put } from "@vercel/blob";
import { checkPassword, jsonBody, readCookie, sameSite } from "./_auth.js";
import { APP_HTML, LOGIN_HTML } from "./_portfolio-page.js";

const COOKIE = "pf_session";
const MAX_AGE = 60 * 60 * 24 * 90;
const HOLD = "portfolio/holdings.json";
const RANGES = { "1d": ["1d", "5m", 300], "5d": ["5d", "30m", 1800], "1mo": ["1mo", "1d", 86400], "6mo": ["6mo", "1d", 86400], "1y": ["1y", "1d", 86400], "5y": ["5y", "1wk", 604800] };

const mac = (s) => {
  const k = process.env.AUTH_SECRET;
  if (!k || k.length < 32) throw new Error("AUTH_SECRET is not set");
  return crypto.createHmac("sha256", k).update(`portfolio:${s}`).digest("base64url");
};
function authed(req) {
  try {
    const [exp, sig] = String(readCookie(req, COOKIE) ?? "").split(".");
    if (!exp || !sig || !(+exp > Date.now() / 1000)) return false;
    const a = Buffer.from(sig), b = Buffer.from(mac(exp));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
const setCookie = (res) => {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  res.setHeader("Set-Cookie", `${COOKIE}=${exp}.${mac(exp)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`);
};
const clearCookie = (res) => res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);

// failed logins per IP (per function instance) – the generated password is long, this only slows down guessing
const fails = new Map();
const ipOf = (req) => String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim() || "?";
const tooMany = (ip) => {
  const f = fails.get(ip);
  return f && Date.now() - f.t < 15 * 60e3 && f.n >= 8;
};

const notFound = (e) => /not.?found|does not exist|404/i.test(`${e?.name} ${e?.message}`);
async function loadHoldings() {
  try {
    const r = await get(HOLD, { access: "private", useCache: false });
    if (!r?.stream) return { cash: 0, items: [] };
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (notFound(e)) return { cash: 0, items: [] };
    throw e;
  }
}
const num = (v, max) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};
function cleanHoldings(h) {
  if (!h || typeof h !== "object" || !Array.isArray(h.items) || h.items.length > 30) return null;
  const items = [];
  for (const it of h.items) {
    const sym = String(it?.sym ?? "").trim().toUpperCase();
    const units = num(it?.units, 1e7), avg = num(it?.avg, 1e7), target = num(it?.target ?? 0, 100);
    if (!/^[A-Z0-9.\-^=]{1,20}$/.test(sym) || units == null || avg == null || target == null) return null;
    items.push({ sym, name: String(it?.name ?? sym).trim().slice(0, 60) || sym, units, avg, target });
  }
  const cash = num(h.cash ?? 0, 1e9);
  if (cash == null) return null;
  return { cash, cashTarget: num(h.cashTarget ?? 0, 100) ?? 0, items, updated: new Date().toISOString() };
}

// Yahoo Finance chart API (no key); cached per instance, stale data is used when Yahoo fails
const cache = new Map();
async function yahoo(sym, range) {
  const [r, interval] = RANGES[range];
  const key = `${sym}|${range}`;
  const c = cache.get(key);
  const ttl = range === "1d" || range === "5d" ? 55e3 : 15 * 60e3;
  if (c && Date.now() - c.t < ttl) return c.v;
  let err;
  for (const host of ["query1", "query2"]) {
    try {
      const u = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${r}&interval=${interval}&includePrePost=false`;
      const resp = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!resp.ok) throw new Error(`Yahoo ${resp.status}`);
      const res = (await resp.json())?.chart?.result?.[0];
      if (!res?.meta) throw new Error("Yahoo: no data");
      const m = res.meta, ts = res.timestamp ?? [], cl = res.indicators?.quote?.[0]?.close ?? [];
      const pts = [];
      ts.forEach((t, i) => cl[i] != null && pts.push([t, cl[i]]));
      const v = { price: m.regularMarketPrice ?? pts.at(-1)?.[1] ?? null, prev: m.chartPreviousClose ?? m.previousClose ?? null, time: m.regularMarketTime ?? null, cur: m.currency ?? null, tp: m.currentTradingPeriod?.regular ?? null, pts };
      cache.set(key, { t: Date.now(), v });
      return v;
    } catch (e) {
      err = e;
    }
  }
  if (c) return { ...c.v, stale: true };
  throw err;
}
const thin = (pts, n = 80) => (pts.length <= n ? pts : pts.filter((_, i) => i % Math.ceil(pts.length / n) === 0 || i === pts.length - 1));

async function quotes(items) {
  const now = Date.now() / 1000, out = {};
  await Promise.all(items.map(async (it) => {
    try {
      const v = await yahoo(it.sym, "1d");
      out[it.sym] = { price: v.price, prev: v.prev, time: v.time, cur: v.cur, open: Boolean(v.tp && now >= v.tp.start && now < v.tp.end), stale: Boolean(v.stale), spark: thin(v.pts).map(([t, p]) => [t, +p.toFixed(4)]) };
    } catch (e) {
      out[it.sym] = { error: String(e?.message ?? e) };
    }
  }));
  return out;
}

async function chart(h, range) {
  const size = RANGES[range][2];
  const data = await Promise.all(h.items.map((it) => yahoo(it.sym, range).catch(() => null)));
  const buckets = new Map(); // bucket → Map(sym → close)
  h.items.forEach((it, i) => {
    for (const [t, p] of data[i]?.pts ?? []) {
      const b = Math.floor(t / size);
      if (!buckets.has(b)) buckets.set(b, new Map());
      buckets.get(b).set(it.sym, p);
    }
  });
  const last = new Map();
  h.items.forEach((it, i) => data[i]?.prev != null && range !== "5y" && last.set(it.sym, data[i].prev));
  const value = () => (h.items.every((it) => last.has(it.sym)) ? h.cash + h.items.reduce((s, it) => s + it.units * last.get(it.sym), 0) : null);
  const base = value();
  const pts = [];
  for (const b of [...buckets.keys()].sort((a, c) => a - c)) {
    for (const [s, p] of buckets.get(b)) last.set(s, p);
    const v = value();
    if (v != null) pts.push([b * size, +v.toFixed(2)]);
  }
  return { range, base: range === "1d" ? base : pts[0]?.[1] ?? null, pts, missing: h.items.filter((_, i) => !data[i]).map((it) => it.sym) };
}

const html = (res, status, body) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  return res.status(status).send(body);
};
const json = (res, status, body) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  return res.status(status).json(body);
};

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const q = req.query?.q;
      if (!q) return html(res, 200, authed(req) ? APP_HTML : LOGIN_HTML);
      if (!authed(req)) return json(res, 401, { error: "Prihlás sa." });
      const h = await loadHoldings();
      if (q === "data") return json(res, 200, { holdings: h, quotes: await quotes(h.items), now: Date.now() });
      if (q === "chart") {
        const r = RANGES[req.query.r] ? req.query.r : "1d";
        return json(res, 200, await chart(h, r));
      }
      return json(res, 400, { error: "Neznáma požiadavka." });
    }
    if (req.method !== "POST") return json(res, 405, { error: "Nepovolená metóda." });
    if (!sameSite(req)) return json(res, 403, { error: "Nepovolený pôvod požiadavky." });
    const body = jsonBody(req) ?? {};
    if (body.akcia === "prihlasenie") {
      const ip = ipOf(req);
      if (tooMany(ip)) return json(res, 429, { error: "Priveľa pokusov. Skús to o 15 minút." });
      const ok = typeof body.heslo === "string" && body.heslo.length <= 200 && (await checkPassword(body.heslo.trim(), process.env.PORTFOLIO_HESLO));
      if (!ok) {
        const f = fails.get(ip);
        fails.set(ip, f && Date.now() - f.t < 15 * 60e3 ? { n: f.n + 1, t: f.t } : { n: 1, t: Date.now() });
        await new Promise((r) => setTimeout(r, 700));
        return json(res, 401, { error: "Nesprávne heslo." });
      }
      fails.delete(ip);
      setCookie(res);
      return json(res, 200, { ok: true });
    }
    if (body.akcia === "odhlasenie") {
      clearCookie(res);
      return json(res, 200, { ok: true });
    }
    if (!authed(req)) return json(res, 401, { error: "Prihlás sa." });
    if (body.akcia === "ulozit") {
      const h = cleanHoldings(body.holdings);
      if (!h) return json(res, 400, { error: "Neplatné údaje – skontroluj symboly a čísla." });
      await put(HOLD, JSON.stringify(h), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
      return json(res, 200, { ok: true, holdings: h });
    }
    return json(res, 400, { error: "Neznáma akcia." });
  } catch (e) {
    console.error("portfolio", e);
    return json(res, 500, { error: "Chyba servera." });
  }
}
