// Vercel Function: players and leaderboards of the study tests at /skuskovy-test/ and /skuskovy-test-2/ (not linked from the site).
// Every test has its own players' progress, leaderboard and cookie (makeTest below); ?t=2 selects the second one. Its players
// log in with the account of the first test: the first login copies name + password hash, the progress starts from zero.
//   GET  /api/skuska                                   → { user: {meno, hist, best} | null, rebricek: [...] }
//   POST /api/skuska { akcia: "registracia", meno, heslo, email }   → with e-mail verification on: sends a 6-digit code
//   POST /api/skuska { akcia: "overenie", meno, kod }               → finishes the registration
//   POST /api/skuska { akcia: "znova", meno }                       → sends a new code
//   POST /api/skuska { akcia: "prihlasenie", meno, heslo }
//   POST /api/skuska { akcia: "overit-email", email } / { akcia: "overit-kod", kod }  (logged-in older accounts)
// E-mail verification is on when RESEND_API_KEY is set (sender SKUSKA_MAIL_FROM, default test@overauto.eu). Then only
// verified players are on the leaderboard (markers under skuska/lb2/). Registrations and code e-mails are rate limited
// per IP and per e-mail (skuska/limit/...).
//   POST /api/skuska { akcia: "odhlasenie" }
//   POST /api/skuska { akcia: "postup", hist, best }   (logged in; saves progress, updates the leaderboard)
//   POST /api/skuska { akcia: "zmazanie", heslo }       (logged in; deletes the player and their leaderboard row)
// Private Vercel Blob store (same as the OverAuto accounts, separate prefix):
//   skuska/hraci/<sha256(name)>.json  – name, scrypt hash of the password, progress per question, best exam
//   skuska/lb/<id>~<correct>~<ok>~<all>~<best>~k<rounds>~<base64url name>  – one empty marker per player; the whole leaderboard
//                                     is read with a single list() call (no shared file → no write conflicts)
// Session: own cookie "sk_session" (HMAC with AUTH_SECRET in a separate "skuska|" domain), unrelated to OverAuto login.
import crypto from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import { checkPassword, hashPassword, jsonBody, readCookie, sameSite } from "./_auth.js";

const MAX_AGE = 60 * 60 * 24 * 180;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,22}[\p{L}\p{N}._-]$/u;
const MAX_Q = 400; // the test has 246 questions; anything larger is not a real progress record
const MAIL_ON = () => Boolean(process.env.RESEND_API_KEY);
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const CODE_TTL = 15 * 60 * 1000;
const REG_PER_IP = Number(process.env.SKUSKA_REG_PER_IP || 1); // registrations per IP address per 24 h
// offensive names: cannot be registered and are hidden from the leaderboard (checked without diacritics / leetspeak)
const BLOCK = /n[i!y]+g+[ae3]*r|n[ie]gg|negr(?!on)|kurv|p[i!]c[ou]|p[i!]ca(?!ss)|kokot|j[e3]b[ae]|buz[e3]r|hitl[e3]r|nazi(?!m)|f+u+c+k|sh[i!]t|cunt|whore|retard|d[e3]b[i!]l|mrd(?!en|an)|chuj|pussy|kkt/;
const normName = (n) => String(n ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
const fold = (n) => normName(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[0@]/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/[\s._-]+/g, "");
const offensive = (n) => BLOCK.test(fold(n));

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is not set");
  return s;
}
/** One test: root = blob prefix, cookie, domain = HMAC domain, TOTAL_Q = number of questions (all correct = a round is finished),
 *  regEnv = registrations are closed unless this env variable is "1", accountsFrom = prefix of the test whose accounts may log in. */
function makeTest({ root, COOKIE, domain, TOTAL_Q, regEnv, accountsFrom = null }) {
const BOARD = `${root}/rebricek.json`;
const MARKER = new RegExp(`^${root}/lb2?/([0-9a-f]{40})~(\\d+)~(\\d+)~(\\d+)~(\\d+|x)~(?:k(\\d+)~)?([A-Za-z0-9_-]+)$`);
const REG_OPEN = () => process.env[regEnv] === "1";
const mac = (p) => crypto.createHmac("sha256", secret()).update(domain + p).digest();
const playerId = (n) => crypto.createHash("sha256").update(normName(n).toLowerCase()).digest("hex").slice(0, 40);
const playerPath = (id) => `${root}/hraci/${id}.json`;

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
    const ok = int(v.ok, 10000);
    // c = correct answers in the current round (older clients did not send it: then all ok count)
    out[k] = { ok, bad: int(v.bad, 10000), s: int(v.s, 10000), last: v.last === 1 ? 1 : v.last === 0 ? 0 : null, c: v.c == null ? ok : Math.min(ok, int(v.c, 10000)) };
  }
  return out;
}
const LIVE_MS = 3 * 60e3;
const REG_CLOSED_MSG = "Registrácia je uzavretá. Prihlásiť sa môžu len existujúci hráči.";
// mast = questions answered correctly at least once in the current round (shown as "x / 246")
function score(hist) {
  let mast = 0, ok = 0, all = 0;
  for (const v of Object.values(hist)) {
    if ((v.c ?? v.ok) > 0) mast++;
    ok += v.ok;
    all += v.ok + v.bad;
  }
  return { mast, ok, all };
}

const LBP = () => (MAIL_ON() ? `${root}/lb2/` : `${root}/lb/`);
const b64 = (s) => Buffer.from(s, "utf8").toString("base64url");
const unb64 = (s) => Buffer.from(s, "base64url").toString("utf8");

/** All leaderboard markers → rows {id, meno, mast, ok, all, best, kola, t} (newest marker per player wins).
 *  Markers without the "k<rounds>" part are from before mast meant "answered correctly"; board() rewrites them. */
async function readBoard() {
  const rows = new Map();
  let cursor;
  do {
    const r = await list({ prefix: LBP(), limit: 1000, cursor });
    for (const b of r.blobs) {
      const m = MARKER.exec(b.pathname);
      if (!m) continue;
      const t = new Date(b.uploadedAt).getTime();
      const old = rows.get(m[1]);
      if (old && old.t >= t) continue;
      rows.set(m[1], { id: m[1], meno: unb64(m[7]), mast: +m[2], ok: +m[3], all: +m[4], best: m[5] === "x" ? null : +m[5], kola: m[6] == null ? null : +m[6], t, path: b.pathname });
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return [...rows.values()];
}
/** Replaces the player's marker (row = null removes the player from the leaderboard). */
async function updateBoard(id, row) {
  const LB = LBP();
  const old = (await list({ prefix: `${LB}${id}~`, limit: 100 })).blobs.map((b) => b.pathname);
  let keep = null;
  if (row) {
    keep = `${LB}${id}~${row.mast}~${row.ok}~${row.all}~${row.best ?? "x"}~k${row.kola ?? 0}~${b64(row.meno)}`;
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
    // live = answered a question in the last few minutes (every answer rewrites the player's marker)
    .map(({ meno, mast, ok, all, best, kola, t }) => ({ meno, mast, ok, all, best: best ?? null, kola: kola ?? 0, live: Date.now() - t < LIVE_MS }));
}
/** One-time move of the old shared skuska/rebricek.json into markers. */
let migrated = false;
async function migrate() {
  if (migrated || MAIL_ON()) return;
  migrated = true;
  const { data } = await load(BOARD, true);
  if (!data?.players) return;
  const have = new Set((await readBoard()).map((r) => r.id));
  await Promise.all(Object.entries(data.players).filter(([id]) => /^[0-9a-f]{40}$/.test(id) && !have.has(id)).map(([id, r]) => updateBoard(id, r)));
  await del(BOARD).catch(() => {});
}
async function board() {
  await migrate().catch((e) => console.error(`${root} migrate`, e?.message));
  let rows = await readBoard();
  const old = rows.filter((r) => r.kola == null);
  if (old.length) {
    // one-time rewrite of old-format markers from the players' files
    await Promise.all(old.map(async (r) => {
      const { data: rec } = await load(playerPath(r.id), true);
      await updateBoard(r.id, rec && onBoard(rec) ? row(rec) : null);
    })).catch((e) => console.error(`${root} rewrite`, e?.message));
    rows = await readBoard();
  }
  return ranking(rows.filter((r) => r.kola != null));
}
const row = (rec) => ({ meno: rec.meno, ...score(rec.hist ?? {}), best: rec.best ?? null, kola: rec.kola ?? 0 });
const normEmail = (e) => String(e ?? "").trim().toLowerCase();
const emailPath = (e) => `${root}/emaily/${crypto.createHash("sha256").update(normEmail(e)).digest("hex").slice(0, 40)}.json`;
const pendingPath = (id) => `${root}/cakajuce/${id}.json`;
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");
const codeHash = (scope, code) => mac(`code|${scope}|${String(code).replace(/\D/g, "")}`).toString("base64url");
const codeOk = (scope, code, stored) => {
  const a = Buffer.from(codeHash(scope, code)), b = Buffer.from(String(stored ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const left = (n) => (n <= 0 ? "Pošli si nový kód." : n === 1 ? "Zostáva 1 pokus." : n <= 4 ? `Zostávajú ${n} pokusy.` : `Zostáva ${n} pokusov.`);
const mask = (e) => e.replace(/^(.).*?(.?)@/, (_, a, b) => `${a}***${b}@`);
const ipOf = (req) => String(req.headers["x-forwarded-for"] ?? req.headers["x-real-ip"] ?? "").split(",")[0].trim() || "?";

/** Rate limit: {over, record()} – record() is called only when the action really happened. */
async function limiter(kind, key, max, windowMs) {
  const h = crypto.createHash("sha256").update(`${kind}|${key}|${secret().slice(0, 12)}`).digest("hex").slice(0, 32);
  const prefix = `${root}/limit/${kind}/${h}/`;
  const now = Date.now();
  const { blobs } = await list({ prefix, limit: 500 });
  const recent = blobs.filter((b) => now - Number(b.pathname.slice(prefix.length)) < windowMs);
  return {
    over: recent.length >= max,
    record: () => put(prefix + Date.now(), "1", { access: "private", contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true }),
  };
}
/** true = over the limit (max actions per window) for this kind+key; otherwise records the action. */
async function limited(kind, key, max, windowMs) {
  const h = crypto.createHash("sha256").update(`${kind}|${key}|${secret().slice(0, 12)}`).digest("hex").slice(0, 32);
  const prefix = `${root}/limit/${kind}/${h}/`;
  const now = Date.now();
  const { blobs } = await list({ prefix, limit: 500 });
  const recent = blobs.filter((b) => now - Number(b.pathname.slice(prefix.length)) < windowMs);
  const old = blobs.filter((b) => !recent.includes(b)).map((b) => b.pathname);
  if (old.length) del(old).catch(() => {});
  if (recent.length >= max) return true;
  await put(prefix + now, "1", { access: "private", contentType: "text/plain", addRandomSuffix: false, allowOverwrite: true });
  return false;
}
async function sendCode(email, meno, code) {
  const from = process.env.SKUSKA_MAIL_FROM || "Skúškový test <test@overauto.eu>";
  const html = `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px;color:#0e1424">
<h2 style="margin:0 0 12px">Skúškový test – overovací kód</h2><p>Ahoj ${meno.replace(/[<>&"]/g, "")},</p><p>tvoj kód na dokončenie registrácie:</p>
<p style="font-size:34px;font-weight:800;letter-spacing:8px;background:#eef1f7;border-radius:12px;padding:14px 0;text-align:center;margin:16px 0">${code}</p>
<p style="color:#5a6378;font-size:14px">Kód platí 15 minút. Ak si sa neregistroval ty, tento e-mail ignoruj.</p></div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email], subject: `${code} je tvoj kód do Skúškového testu`, html, text: `Tvoj overovací kód: ${code} (platí 15 minút).` }),
  });
  if (!r.ok) {
    console.error("skuska mail", r.status, (await r.text()).slice(0, 300));
    throw Object.assign(new Error("mail"), { mail: true });
  }
}
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
let cache = null;
const view = (r) => ({ meno: r.meno, hist: r.hist ?? {}, best: r.best ?? null, kola: r.kola ?? 0, overene: Boolean(r.overene) || !MAIL_ON(), email: r.email ? mask(r.email) : null });
const onBoard = (r) => !MAIL_ON() || Boolean(r.overene);

async function handler(req, res) {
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
      const user = s && me.data ? view(me.data) : null;
      return res.status(200).json({ ok: true, mail: MAIL_ON(), reg: REG_OPEN(), user, rebricek: rows });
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
      if (akcia === "registracia" && !REG_OPEN()) return fail(res, 403, REG_CLOSED_MSG);
      if (akcia === "registracia" && offensive(meno)) return fail(res, 400, "Toto meno nie je povolené. Vyber si iné.");
      if (heslo.length < 4 || heslo.length > 200) return fail(res, 400, "Heslo musí mať aspoň 4 znaky.");
      const id = playerId(meno);
      let { data: rec } = await load(playerPath(id), true);
      if (akcia === "prihlasenie") {
        if (!rec && accountsFrom) {
          // first login here: the account of the other test, with its own progress from zero
          const { data: src } = await load(`${accountsFrom}/hraci/${id}.json`, true);
          if (!src || !(await checkPassword(heslo, src.heslo))) return fail(res, 401, "Nesprávne meno alebo heslo.");
          rec = { meno: src.meno, heslo: src.heslo, vytvorene: new Date().toISOString(), hist: {}, best: null };
          if (src.overene) rec.overene = true;
          await save(playerPath(id), rec);
          await updateBoard(id, onBoard(rec) ? row(rec) : null);
          cache = null;
          setCookie(res, id, rec.meno);
          return res.status(200).json({ ok: true, user: view(rec) });
        }
        if (!rec || !(await checkPassword(heslo, rec.heslo))) return fail(res, 401, "Nesprávne meno alebo heslo.");
        setCookie(res, id, rec.meno);
        return res.status(200).json({ ok: true, user: view(rec) });
      }
      if (rec) return fail(res, 409, "Toto meno už niekto používa. Vyber si iné alebo sa prihlás.");
      if (body.web) return fail(res, 400, "Registrácia sa nepodarila."); // honeypot field, only bots fill it in
      const regLimit = await limiter("reg1", ipOf(req), REG_PER_IP, 24 * 3600e3);
      if (regLimit.over) return fail(res, 429, "Z tejto siete (IP adresy) sa dnes už niekto zaregistroval. Skús to zajtra alebo cez mobilné dáta.");
      const hist = cleanHist(body.hist);
      const best = Number.isFinite(body.best) ? Math.max(0, Math.min(100, Math.round(body.best))) : null;
      if (MAIL_ON()) {
        const email = normEmail(body.email);
        if (!EMAIL.test(email)) return fail(res, 400, "Zadaj platný e-mail – pošleme naň overovací kód.");
        if ((await load(emailPath(email), true)).data) return fail(res, 409, "S týmto e-mailom už je zaregistrovaný iný hráč.");
        const { data: pend } = await load(pendingPath(id), true);
        if (pend && pend.exp > Date.now() && pend.email !== email) return fail(res, 409, "Toto meno si práve niekto registruje. Vyber si iné.");
        if (await limited("mail", email, 4, 3600e3)) return fail(res, 429, "Na tento e-mail sme už poslali viac kódov. Skús to o hodinu.");
        const code = newCode();
        await save(pendingPath(id), { meno, email, heslo: await hashPassword(heslo), kod: codeHash(id, code), exp: Date.now() + CODE_TTL, pokusy: 0, hist, best });
        await sendCode(email, meno, code);
        await regLimit.record();
        return res.status(200).json({ ok: true, overenie: true, meno, email: mask(email) });
      }
      const record = { meno, heslo: await hashPassword(heslo), vytvorene: new Date().toISOString(), hist, best };
      try {
        await save(playerPath(id), record, { allowOverwrite: false });
      } catch (e) {
        if (/already exists|precondition|412/i.test(`${e?.name} ${e?.message}`)) return fail(res, 409, "Toto meno už niekto používa.");
        throw e;
      }
      await regLimit.record();
      await updateBoard(id, row(record));
      cache = null;
      setCookie(res, id, meno);
      return res.status(200).json({ ok: true, user: view(record) });
    }

    if (akcia === "overenie" || akcia === "znova") {
      if (!REG_OPEN()) return fail(res, 403, REG_CLOSED_MSG);
      const meno = normName(body.meno), id = playerId(meno);
      const { data: pend } = await load(pendingPath(id), true);
      if (!pend || pend.exp < Date.now() - (akcia === "znova" ? 24 * 3600e3 : 0))
        return fail(res, 400, "Kód vypršal alebo registrácia neexistuje. Zaregistruj sa znova.");
      if (akcia === "znova") {
        if (await limited("mail", pend.email, 4, 3600e3)) return fail(res, 429, "Poslali sme už viac kódov. Skús to o hodinu.");
        const code = newCode();
        Object.assign(pend, { kod: codeHash(id, code), exp: Date.now() + CODE_TTL, pokusy: 0 });
        await save(pendingPath(id), pend);
        await sendCode(pend.email, pend.meno, code);
        return res.status(200).json({ ok: true, overenie: true, meno: pend.meno, email: mask(pend.email) });
      }
      if (pend.pokusy >= 5) return fail(res, 429, "Príliš veľa nesprávnych pokusov. Pošli si nový kód.");
      if (!codeOk(id, body.kod, pend.kod)) {
        pend.pokusy = (pend.pokusy || 0) + 1;
        await save(pendingPath(id), pend);
        return fail(res, 400, `Nesprávny kód. ${left(5 - pend.pokusy)}`);
      }
      if ((await load(playerPath(id), true)).data) return fail(res, 409, "Toto meno už medzitým niekto zaregistroval.");
      if ((await load(emailPath(pend.email), true)).data) return fail(res, 409, "S týmto e-mailom už je zaregistrovaný iný hráč.");
      const record = { meno: pend.meno, heslo: pend.heslo, email: pend.email, overene: true, vytvorene: new Date().toISOString(), hist: pend.hist ?? {}, best: pend.best ?? null };
      await save(playerPath(id), record, { allowOverwrite: false });
      await save(emailPath(pend.email), { id });
      await del(pendingPath(id)).catch(() => {});
      await updateBoard(id, row(record));
      cache = null;
      setCookie(res, id, record.meno);
      return res.status(200).json({ ok: true, user: view(record) });
    }

    if (akcia === "overit-email" || akcia === "overit-kod") {
      const s = session(req);
      if (!s) return fail(res, 401, "Nie si prihlásený.");
      if (!MAIL_ON()) return fail(res, 400, "Overovanie e-mailu nie je zapnuté.");
      const { data: rec } = await load(playerPath(s.id), true);
      if (!rec) return fail(res, 401, "Účet neexistuje.");
      if (rec.overene) return res.status(200).json({ ok: true, user: view(rec) });
      if (akcia === "overit-email") {
        const email = normEmail(body.email);
        if (!EMAIL.test(email)) return fail(res, 400, "Zadaj platný e-mail.");
        if ((await load(emailPath(email), true)).data) return fail(res, 409, "S týmto e-mailom už je zaregistrovaný iný hráč.");
        if (await limited("mail", email, 4, 3600e3) || await limited("mailip", ipOf(req), 30, 3600e3))
          return fail(res, 429, "Poslali sme už viac kódov. Skús to o hodinu.");
        const code = newCode();
        rec.cakajuci = { email, kod: codeHash(s.id + "|e", code), exp: Date.now() + CODE_TTL, pokusy: 0 };
        await save(playerPath(s.id), rec);
        await sendCode(email, rec.meno, code);
        return res.status(200).json({ ok: true, overenie: true, email: mask(email) });
      }
      const c = rec.cakajuci;
      if (!c || c.exp < Date.now()) return fail(res, 400, "Kód vypršal. Pošli si nový.");
      if (c.pokusy >= 5) return fail(res, 429, "Príliš veľa nesprávnych pokusov. Pošli si nový kód.");
      if (!codeOk(s.id + "|e", body.kod, c.kod)) {
        c.pokusy++;
        await save(playerPath(s.id), rec);
        return fail(res, 400, `Nesprávny kód. ${left(5 - c.pokusy)}`);
      }
      if ((await load(emailPath(c.email), true)).data) return fail(res, 409, "S týmto e-mailom už je zaregistrovaný iný hráč.");
      rec.email = c.email;
      rec.overene = true;
      delete rec.cakajuci;
      await save(playerPath(s.id), rec);
      await save(emailPath(rec.email), { id: s.id });
      await updateBoard(s.id, row(rec));
      cache = null;
      return res.status(200).json({ ok: true, user: view(rec) });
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
      let kolo = false;
      if (body.kolo) {
        // a round is done when every question was answered correctly in it, or (mode "Postupne") when all questions
        // were answered and at least 246 answers were given since the last trophy
        const sc = score(rec.hist);
        const since = sc.all - (rec.kolaAll ?? 0);
        const seen = Object.values(rec.hist).filter((v) => v.ok + v.bad > 0).length;
        if (sc.mast >= TOTAL_Q || (body.kolo === "seq" && seen >= TOTAL_Q && since >= TOTAL_Q)) {
          rec.kola = (rec.kola ?? 0) + 1;
          rec.kolaAll = sc.all;
          for (const v of Object.values(rec.hist)) v.c = 0; // the leaderboard number starts again from zero
          kolo = true;
        }
      }
      if (Number.isFinite(body.best)) rec.best = Math.max(rec.best ?? 0, Math.max(0, Math.min(100, Math.round(body.best))));
      rec.zmenene = new Date().toISOString();
      await save(playerPath(s.id), rec); // the player's own file: last write wins (e.g. two open tabs)
      if (onBoard(rec)) await updateBoard(s.id, row(rec));
      cache = null;
      return res.status(200).json({ ok: true, kolo, kola: rec.kola ?? 0, rebricek: await board() });
    }
    if (akcia === "admin-zmazat") {
      // removes players by name (spam / bots): POST {akcia, kluc: SKUSKA_ADMIN, mena: ["…"]}
      const key = process.env.SKUSKA_ADMIN;
      const got = Buffer.from(String(body.kluc ?? "")), exp = Buffer.from(String(key ?? ""));
      if (!key || key.length < 24 || got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) return fail(res, 403, "Zakázané.");
      const out = [];
      for (const meno of [].concat(body.mena ?? []).slice(0, 200)) {
        const id = playerId(meno);
        const { data: rec } = await load(playerPath(id), true);
        if (rec) await del(playerPath(id)).catch(() => {});
        if (rec?.email) await del(emailPath(rec.email)).catch(() => {});
        await del(pendingPath(id)).catch(() => {});
        for (const prefix of [`${root}/lb/`, `${root}/lb2/`]) {
          const stale = (await list({ prefix: `${prefix}${id}~`, limit: 100 })).blobs.map((b) => b.pathname);
          if (stale.length) await del(stale).catch(() => {});
        }
        out.push({ meno, ucet: Boolean(rec) });
      }
      cache = null;
      return res.status(200).json({ ok: true, zmazane: out });
    }

    if (akcia === "zmazanie") {
      const s = session(req);
      if (!s) return fail(res, 401, "Nie si prihlásený.");
      const { data: rec } = await load(playerPath(s.id), true);
      if (rec && !(await checkPassword(String(body.heslo ?? ""), rec.heslo))) return fail(res, 401, "Nesprávne heslo.");
      if (rec) await del(playerPath(s.id));
      if (rec?.email) await del(emailPath(rec.email)).catch(() => {});
      await updateBoard(s.id, null);
      clearCookie(res);
      return res.status(200).json({ ok: true });
    }
    return fail(res, 400, "Neznáma akcia.");
  } catch (e) {
    if (e?.mail) return fail(res, 502, "E-mail s kódom sa nepodarilo odoslať. Skontroluj adresu alebo to skús o chvíľu.");
    console.error("skuska", e?.message);
    return fail(res, 500, "Server je dočasne nedostupný, skús to o chvíľu.");
  }
}
return handler;
}

const TESTS = {
  1: makeTest({ root: "skuska", COOKIE: "sk_session", domain: "skuska|", TOTAL_Q: 246, regEnv: "SKUSKA_REG_OPEN" }),
  2: makeTest({ root: "skuska2", COOKIE: "sk2_session", domain: "skuska2|", TOTAL_Q: 92, regEnv: "SKUSKA2_REG_OPEN", accountsFrom: "skuska" }),
};
export default function skuska(req, res) {
  return (req.query?.t === "2" ? TESTS[2] : TESTS[1])(req, res);
}
