// Private portfolio page at /portfolio (rewritten to this function) – only for the site owner.
// GET  /api/portfolio            → the app page (valid cookie) or the login page
// GET  /api/portfolio?q=data     → holdings + current quotes (Yahoo Finance chart API, ~15 min delayed)
// GET  /api/portfolio?q=chart&r= → portfolio value series for a range (today's units applied to past prices)
// GET  /api/portfolio?q=sym&s=&r= → price series of one fund / US index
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
// When the European exchanges are closed, the current value is estimated from US-traded instruments
// (futures / US ETFs on the same markets, converted to EUR). fx: "EUR" = USD asset of an unhedged EUR fund,
// "JPYH" = Japan in USD → local (EUR-hedged fund follows the local index), null = hedged / already local.
const PROXY = {
  "IUSE.L": [{ s: "ES=F", w: 1, fx: null, n: "S&P 500 futures" }],
  "SXR7.DE": [{ s: "EZU", w: 1, fx: "EUR", n: "EZU (eurozóna v USA)" }],
  "ZPRS.DE": [{ s: "IWM", w: 0.6, fx: "EUR", n: "IWM (malé firmy USA)" }, { s: "SCZ", w: 0.4, fx: "EUR", n: "SCZ (malé firmy mimo USA)" }],
  "XMK9.DE": [{ s: "EWJ", w: 1, fx: "JPYH", n: "EWJ (Japonsko v USA)" }],
  "AMEA.DE": [{ s: "AAXJ", w: 1, fx: "EUR", n: "AAXJ (Ázia v USA)" }],
  "IS3N.DE": [{ s: "IEMG", w: 1, fx: "EUR", n: "IEMG (rozvíjajúce sa trhy v USA)" }],
};
const US = [
  { s: "^GSPC", n: "S&P 500", f: "ES=F" },
  { s: "^IXIC", n: "Nasdaq", f: "NQ=F" },
  { s: "^DJI", n: "Dow Jones", f: "YM=F" },
  { s: "ES=F", n: "S&P 500 futures" },
  { s: "EURUSD=X", n: "EUR/USD" },
];
const RANGES = { "5d5m": ["5d", "5m", 300], "1d": ["1d", "5m", 300], "5d": ["5d", "30m", 1800], "1mo": ["1mo", "1d", 86400], "6mo": ["6mo", "1d", 86400], "1y": ["1y", "1d", 86400], "5y": ["5y", "1wk", 604800] };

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
async function yahoo(sym, range, pp = false) {
  const [r, interval] = RANGES[range];
  const key = `${sym}|${range}|${pp}`;
  const c = cache.get(key);
  const ttl = ["1d", "5d", "5d5m"].includes(range) ? 55e3 : 15 * 60e3;
  if (c && Date.now() - c.t < ttl) return c.v;
  let err;
  for (const host of ["query1", "query2"]) {
    try {
      const u = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${r}&interval=${interval}&includePrePost=${pp}`;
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

const at = (pts, t) => {
  let v = pts[0]?.[1] ?? null;
  for (const [pt, p] of pts) {
    if (pt > t) break;
    v = p;
  }
  return v;
};
/** Estimated change of a fund since its last trade, from proxies that trade later (null = nothing newer). */
async function estimate(sym, since) {
  const px = PROXY[sym];
  if (!px || !since) return null;
  const need = [...new Set(px.map((p) => p.s).concat(px.some((p) => p.fx === "EUR") ? ["EURUSD=X"] : [], px.some((p) => p.fx === "JPYH") ? ["JPY=X"] : []))];
  const ser = Object.fromEntries(await Promise.all(need.map(async (s) => [s, (await yahoo(s, "5d5m", true)).pts])));
  const ret = (s) => {
    const pts = ser[s], a = at(pts, since), b = pts.at(-1)?.[1];
    return a && b ? b / a - 1 : 0;
  };
  let r = 0, until = 0;
  for (const p of px) {
    let x = ret(p.s);
    if (p.fx === "EUR") x = (1 + x) / (1 + ret("EURUSD=X")) - 1;
    if (p.fx === "JPYH") x = (1 + x) * (1 + ret("JPY=X")) - 1;
    r += p.w * x;
    until = Math.max(until, ser[p.s].at(-1)?.[0] ?? 0);
  }
  if (until < since + 600) return null; // nothing traded since the fund's last price
  return { r, until, src: px.map((p) => p.n).join(" + ") };
}

async function quotes(items) {
  const now = Date.now() / 1000, out = {};
  await Promise.all(items.map(async (it) => {
    try {
      const v = await yahoo(it.sym, "1d");
      const open = Boolean(v.tp && now >= v.tp.start && now < v.tp.end);
      const q = { price: v.price, prev: v.prev, time: v.time, cur: v.cur, open, stale: Boolean(v.stale), spark: thin(v.pts).map(([t, p]) => [t, +p.toFixed(4)]) };
      if (!open) {
        const e = await estimate(it.sym, v.time).catch(() => null);
        if (e && v.price != null) q.est = { price: +(v.price * (1 + e.r)).toFixed(4), r: e.r, until: e.until, src: e.src };
      }
      out[it.sym] = q;
    } catch (e) {
      out[it.sym] = { error: String(e?.message ?? e) };
    }
  }));
  return out;
}
async function usMarket() {
  const now = Date.now() / 1000;
  return (await Promise.all(US.map(async (u) => {
    try {
      const v = await yahoo(u.s, "1d");
      const open = Boolean(v.tp && now >= v.tp.start && now < v.tp.end);
      const row = { s: u.s, n: u.n, price: v.price, prev: v.prev, time: v.time, cur: v.cur, open, spark: thin(v.pts).map(([t, p]) => [t, +p.toFixed(4)]) };
      // outside regular hours: where the index is heading (pre-market / after-hours) from its futures
      if (!open && u.f && v.price != null && v.time) {
        const f = (await yahoo(u.f, "5d5m", true).catch(() => null))?.pts ?? [];
        const since = v.pts.length ? v.pts.at(-1)[0] + 300 : v.time; // end of the last regular-session bar
        const a = at(f, since), b = f.at(-1);
        if (a && b && b[0] > since + 600) row.ext = { price: +(v.price * (b[1] / a)).toFixed(2), r: b[1] / a - 1, time: b[0], src: u.f };
      }
      return row;
    } catch {
      return null;
    }
  }))).filter(Boolean);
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
      if (q === "data") {
        const [qs, us] = await Promise.all([quotes(h.items), usMarket()]);
        return json(res, 200, { holdings: h, quotes: qs, us, now: Date.now() });
      }
      if (q === "sym") {
        const sym = String(req.query.s ?? "");
        if (!h.items.some((it) => it.sym === sym) && !US.some((u) => u.s === sym)) return json(res, 400, { error: "Neznámy symbol." });
        const r = RANGES[req.query.r] && req.query.r !== "5d5m" ? req.query.r : "1mo";
        const v = await yahoo(sym, r);
        const pts = thin(v.pts, 260).map(([t, p]) => [t, +p.toFixed(4)]);
        return json(res, 200, { sym, range: r, base: r === "1d" ? v.prev : pts[0]?.[1] ?? null, pts });
      }
      if (q === "chart") {
        const r = RANGES[req.query.r] && req.query.r !== "5d5m" ? req.query.r : "1d";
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
