// Vercel Function: players and the leaderboard of the study test at /skuskovy-test/ (not linked from the site).
//   GET  /api/skuska                                   → { user: {meno, hist, best} | null, rebricek: [...] }
//   POST /api/skuska { akcia: "registracia" | "prihlasenie", meno, heslo }
//   POST /api/skuska { akcia: "odhlasenie" }
//   POST /api/skuska { akcia: "postup", hist, best }   (logged in; saves progress, updates the leaderboard)
//   POST /api/skuska { akcia: "zmazanie", heslo }       (logged in; deletes the player and their leaderboard row)
// Private Vercel Blob store (same as the OverAuto accounts, separate prefix):
//   skuska/hraci/<sha256(name)>.json  – name, scrypt hash of the password, progress per question, best exam
//   skuska/lb/<id>~<mast>~<ok>~<all>~<best>~<base64url name>  – one empty marker per player; the whole leaderboard
//                                     is read with a single list() call (no shared file → no write conflicts)
// Session: own cookie "sk_session" (HMAC with AUTH_SECRET in a separate "skuska|" domain), unrelated to OverAuto login.
import crypto from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import { checkPassword, hashPassword, jsonBody, readCookie, sameSite } from "./_auth.js";

const COOKIE = "sk_session";
const MAX_AGE = 60 * 60 * 24 * 180;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,22}[\p{L}\p{N}._-]$/u;
const MAX_Q = 400; // the test has 246 questions; anything larger is not a real progress record
const BOARD = "skuska/rebricek.json";
// offensive names: cannot be registered and are hidden from the leaderboard (checked without diacritics / leetspeak)
const BLOCK = /n[i!y]+g+[ae3]*r|n[ie]gg|negr(?!on)|kurv|p[i!]c[ou]|p[i!]ca(?!ss)|kokot|j[e3]b[ae]|buz[e3]r|hitl[e3]r|nazi(?!m)|f+u+c+k|sh[i!]t|cunt|whore|retard|d[e3]b[i!]l|mrd(?!en|an)|chuj|pussy|kkt/;
const fold = (n) => normName(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[0@]/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/[\s._-]+/g, "");
const offensive = (n) => BLOCK.test(fold(n));

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is not set");
  return s;
}
const mac = (p) => crypto.createHmac("sha256", secret()).update("skuska|" + p).digest();
const normName = (n) => String(n ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
const playerId = (n) => crypto.createHash("sha256").update(normName(n).toLowerCase()).digest("hex").slice(0, 40);
const playerPath = (id) => `skuska/hraci/${id}.json`;

function sign(id, meno) {
  const p = Buffer.from(JSON.stringify({ i: id, m: meno, x: Math.floor(Date.now() / 1000) + MAX_AGE })).toString("base64url");
  return `${p}.${mac(p).toString("base64url")}`;
}
function session(req) {
  try {
    const t = readCookie(req, COOKIE);
    if (!t) return null;
    const [p, s] = t.split(".");
    const exp = mac(p), got = Buffer.from(s || "", "base64url");
    if (got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) return null;
    const d = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
    return d && typeof d.i === "string" && d.x > Date.now() / 1000 ? { id: d.i, meno: d.m } : null;
  } catch {
    return null;
  }
}
const setCookie = (res, id, meno) =>
  res.setHeader("Set-Cookie", `${COOKIE}=${sign(id, meno)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
const clearCookie = (res) => res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);

const notFound = (e) => /not.?found|does not exist|404/i.test(`${e?.name} ${e?.message}`);
async function load(path, fresh = false) {
  try {
    const r = await get(path, { access: "private", useCache: !fresh });
    if (!r?.stream) return { data: null, etag: null };
    return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob?.etag ?? null };
  } catch (e) {
    if (notFound(e)) return { data: null, etag: null };
    throw e;
  }
}
const save = (path, data, opts = {}) =>
  put(path, JSON.stringify(data), { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true, ...opts });

/** Keeps only well-formed per-question records {ok, bad, s, last}. */
function cleanHist(h) {
  const out = {};
  if (!h || typeof h !== "object") return out;
  const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  for (const [k, v] of Object.entries(h).slice(0, MAX_Q)) {
    if (!/^\d{1,5}$/.test(k) || !v || typeof v !== "object") continue;
    out[k] = { ok: int(v.ok, 10000), bad: int(v.bad, 10000), s: int(v.s, 10000), last: v.last === 1 ? 1 : v.last === 0 ? 0 : null };
  }
  return out;
}
function score(hist) {
  let mast = 0, ok = 0, all = 0;
  for (const v of Object.values(hist)) {
    if (v.last === 1 && v.s >= 2) mast++;
    ok += v.ok;
    all += v.ok + v.bad;
  }
  return { mast, ok, all };
}

const LB = "skuska/lb/";
const b64 = (s) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s) => Buffer.from(s, "base64url").toString("utf8");

/** All leaderboard markers → rows {id, meno, mast, ok, all, best, t} (newest marker per player wins). */
async function readBoard() {
  const rows = new Map();
  let cursor;
  do {
    const r = await list({ prefix: LB, limit: 1000, cursor });
    for (const b of r.blobs) {
      const m = /^skuska\/lb\/([0-9a-f]{40})~(\d+)~(\d+)~(\d+)~(\d+|x)~([A-Za-z0-9_-]+)$/.exec(b.pathname);
      if (!m) continue;
      const t = new Date(b.uploadedAt).getTime();
      const old = rows.get(m[1]);
      if (old && old.t >= t) continue;
      rows.set(m[1], { id: m[1], meno: unb64(m[6]), mast: +m[2], ok: +m[3], all: +m[4], best: m[5] === "x" ? null : +m[5], t, path: b.pathname });
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return [...rows.values()];
}
/** Replaces the player's marker (row = null removes the player from the leaderboard). */
async function updateBoard(id, row) {
  const old = (await list({ prefix: `${LB}${id}~`, limit: 100 })).blobs.map((b) => b.pathname);
  let keep = null;
  if (row) {
    keep = `${LB}${id}~${row.mast}~${row.ok}~${row.all}~${row.best ?? "x"}~${b64(row.meno)}`;
    if (!old.includes(keep)) await put(keep, "1", { access: "private", contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true });
  }
  const stale = old.filter((p) => p !== keep);
  if (stale.length) await del(stale).catch(() => {});
}
function ranking(rows) {
  return rows
    .filter((p) => !offensive(p.meno))
    .sort((a, b) => b.mast - a.mast || b.ok - a.ok || (b.all ? b.ok / b.all : 0) - (a.all ? a.ok / a.all : 0) || a.t - b.t)
    .slice(0, 100)
    .map(({ meno, mast, ok, all, best }) => ({ meno, mast, ok, all, best: best ?? null }));
}
/** One-time move of the old shared skuska/rebricek.json into markers. */
let migrated = false;
async function migrate() {
  if (migrated) return;
  migrated = true;
  const { data } = await load(BOARD, true);
  if (!data?.players) return;
  const have = new Set((await readBoard()).map((r) => r.id));
  await Promise.all(Object.entries(data.players).filter(([id]) => /^[0-9a-f]{40}$/.test(id) && !have.has(id)).map(([id, r]) => updateBoard(id, r)));
  await del(BOARD).catch(() => {});
}
async function board() {
  await migrate().catch((e) => console.error("skuska migrate", e?.message));
  return ranking(await readBoard());
}
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
let cache = null;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  try {
    if (req.method === "GET") {
      if (req.query?.lb) {
        // live polling (every few seconds): only the leaderboard, briefly cached per function instance
        if (!cache || Date.now() - cache.t > 1500) cache = { t: Date.now(), rows: await board() };
        return res.status(200).json({ ok: true, rebricek: cache.rows });
      }
      const s = session(req);
      const [rows, me] = await Promise.all([board(), s ? load(playerPath(s.id), true) : { data: null }]);
      if (s && !me.data) clearCookie(res);
      const user = s && me.data ? { meno: me.data.meno, hist: me.data.hist ?? {}, best: me.data.best ?? null } : null;
      return res.status(200).json({ ok: true, user, rebricek: rows });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return fail(res, 405, "Nepodporovaná požiadavka.");
    }
    if (!sameSite(req)) return fail(res, 403, "Požiadavka z inej stránky.");
    const body = jsonBody(req);
    const akcia = body?.akcia;

    if (akcia === "odhlasenie") {
      clearCookie(res);
      return res.status(200).json({ ok: true });
    }

    if (akcia === "registracia" || akcia === "prihlasenie") {
      const meno = normName(body.meno), heslo = String(body.heslo ?? "");
      if (!NAME.test(meno)) return fail(res, 400, "Meno musí mať 3 až 24 znakov (písmená, číslice, medzera, . _ -).");
      if (akcia === "registracia" && offensive(meno)) return fail(res, 400, "Toto meno nie je povolené. Vyber si iné.");
      if (heslo.length < 4 || heslo.length > 200) return fail(res, 400, "Heslo musí mať aspoň 4 znaky.");
      const id = playerId(meno);
      const { data: rec } = await load(playerPath(id), true);
      if (akcia === "registracia") {
        if (rec) return fail(res, 409, "Toto meno už niekto používa. Vyber si iné alebo sa prihlás.");
        const hist = cleanHist(body.hist);
        const best = Number.isFinite(body.best) ? Math.max(0, Math.min(100, Math.round(body.best))) : null;
        const record = { meno, heslo: await hashPassword(heslo), vytvorene: new Date().toISOString(), hist, best };
        try {
          await save(playerPath(id), record, { allowOverwrite: false });
        } catch (e) {
          if (/already exists|precondition|412/i.test(`${e?.name} ${e?.message}`)) return fail(res, 409, "Toto meno už niekto používa.");
          throw e;
        }
        await updateBoard(id, { meno, ...score(hist), best });
        setCookie(res, id, meno);
        return res.status(200).json({ ok: true, user: { meno, hist, best } });
      }
      if (!rec || !(await checkPassword(heslo, rec.heslo))) return fail(res, 401, "Nesprávne meno alebo heslo.");
      setCookie(res, id, rec.meno);
      return res.status(200).json({ ok: true, user: { meno: rec.meno, hist: rec.hist ?? {}, best: rec.best ?? null } });
    }

    if (akcia === "postup") {
      const s = session(req);
      if (!s) return fail(res, 401, "Nie si prihlásený.");
      const { data: rec } = await load(playerPath(s.id), true);
      if (!rec) {
        clearCookie(res);
        return fail(res, 401, "Účet neexistuje.");
      }
      rec.hist = cleanHist(body.hist);
      if (Number.isFinite(body.best)) rec.best = Math.max(rec.best ?? 0, Math.max(0, Math.min(100, Math.round(body.best))));
      rec.zmenene = new Date().toISOString();
      await save(playerPath(s.id), rec); // the player's own file: last write wins (e.g. two open tabs)
      await updateBoard(s.id, { meno: rec.meno, ...score(rec.hist), best: rec.best ?? null });
      cache = null;
      return res.status(200).json({ ok: true, rebricek: await board() });
    }
    if (akcia === "zmazanie") {
      const s = session(req);
      if (!s) return fail(res, 401, "Nie si prihlásený.");
      const { data: rec } = await load(playerPath(s.id), true);
      if (rec && !(await checkPassword(String(body.heslo ?? ""), rec.heslo))) return fail(res, 401, "Nesprávne heslo.");
      if (rec) await del(playerPath(s.id));
      await updateBoard(s.id, null);
      clearCookie(res);
      return res.status(200).json({ ok: true });
    }
    return fail(res, 400, "Neznáma akcia.");
  } catch (e) {
    console.error("skuska", e?.message);
    return fail(res, 500, "Server je dočasne nedostupný, skús to o chvíľu.");
  }
}
