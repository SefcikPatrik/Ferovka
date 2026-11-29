/* Férovka – filters for the whole report, injected into every model report by sync-reports.mjs.
 *
 * The reports render the chart (drawChart) and the full ranking (renderTable) from the global DATA array; their own
 * filter bar only filters the table. Here the filter bar (kept in its place above the ranking) gets more filters (year, price from/to,
 * km, fuel, discount, picks only, text search) and every filter applies to the chart and the ranking together: DATA is
 * refilled in place with the matching ads and both are drawn again. "</script" can't occur inside this file.
 */
(() => {
  let data;
  try { data = DATA; } catch { return; } // eslint-disable-line no-undef
  if (!Array.isArray(data) || !data.length || typeof renderTable !== "function") return; // eslint-disable-line no-undef
  const bar = document.querySelector(".filters");
  if (!bar || bar.dataset.fv) return;
  bar.dataset.fv = "1";
  const ALL = data.slice();
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (n) => Math.round(n).toLocaleString("sk-SK");
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let groups = null;
  try { groups = GROUPS; } catch { /* report without groups */ } // eslint-disable-line no-undef

  const FUEL = { diesel: "Diesel", petrol: "Benzín", hybrid: "Hybrid", "plug-in hybrid": "Plug-in hybrid", electric: "Elektro", lpg: "LPG", cng: "CNG" };
  const fuelOf = (d) => {
    const e = norm(d.eg);
    if (/tdi|crdi|dci|hdi|diesel|\bd\b|cdi|\d+d\b|blue/.test(e)) return "Diesel";
    if (/plug-in|phev|e-hybrid|recharge|\bgte\b|\bt8\b|\b\d{2}e\b|\b\d{3} ?e\b/.test(e)) return "Plug-in hybrid";
    if (/elektro|electric|\bev\b/.test(e)) return "Elektro";
    if (/cng|lpg|g-tec|g-tron|tgi|ecofuel/.test(e)) return "Plyn (CNG/LPG)";
    if (/mild|mhev/.test(e)) return "Benzín"; // mild-hybrid petrol (the diesel ones say TDI / d above)
    if (/hybrid|hev/.test(e)) return "Hybrid";
    if (/tsi|tfsi|mpi|fsi|benzin|gdi|dpi|htp|12v|\bt\d\b|\bb[56]\b|\d+i\b|turbo|tce|\bs4\b|rs ?\d|amg|competition|\bm\d{2,3}i?\b|gti|\bx5 m\b/.test(e)) return "Benzín";
    return d.fuel ? FUEL[d.fuel] || String(d.fuel) : null;
  };

  // --- controls ---------------------------------------------------------------------------------------------------
  const years = ALL.map((d) => d.year).filter(Boolean);
  const yMin = Math.min(...years), yMax = Math.max(...years);
  const yearOpts = (label) => `<option value="">${label}</option>` +
    Array.from({ length: yMax - yMin + 1 }, (_, i) => yMax - i).map((y) => `<option>${y}</option>`).join("");
  const kms = [30000, 50000, 75000, 100000, 150000, 200000, 250000, 300000];
  const fuels = [...new Set(ALL.map(fuelOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "sk"));
  const showGroups = Array.isArray(groups) && groups.length > 1 && ALL.some((d) => Number.isInteger(d.cg));

  // equipment level (d.trim / d.tier from sync-reports.mjs + trims.mjs): one level scale for every brand
  const TIERS = { 4: "Najvyššia", 3: "Stredná", 2: "Nižšia", 1: "Najnižšia" };
  const withTrim = ALL.filter((d) => d.trim);
  const showTrim = withTrim.length >= 10;
  const tally = (xs, key) => xs.reduce((m, d) => m.set(key(d), (m.get(key(d)) || 0) + 1), new Map());
  const trimOpts = () => {
    const byName = tally(withTrim, (d) => d.trim);
    const tierOf = new Map(withTrim.map((d) => [d.trim, d.tier]));
    const tiers = [4, 3, 2, 1].map((t) => {
      const names = [...byName].filter(([n]) => tierOf.get(n) === t).sort((a, b) => b[1] - a[1]);
      const n = names.reduce((a, [, c]) => a + c, 0);
      return n ? `<option value="t${t}">${TIERS[t]} (${esc(names.slice(0, 3).map(([k]) => k).join(", "))}) · ${n}</option>` : "";
    }).join("");
    const names = [...byName].sort((a, b) => tierOf.get(b[0]) - tierOf.get(a[0]) || b[1] - a[1])
      .map(([k, c]) => `<option value="n:${esc(k)}">${esc(k)} · ${c}</option>`).join("");
    const pct = Math.round((withTrim.length / ALL.length) * 100);
    return `<option value="">Výbava – všetky (zistená pri ${pct} %)</option><optgroup label="Úroveň výbavy (porovnateľná medzi značkami)">${tiers}</optgroup>` +
      `<optgroup label="Názov výbavy">${names}</optgroup><option value="none">neuvedená v inzeráte · ${ALL.length - withTrim.length}</option>`;
  };
  // body: the reports that split by body have their own select (#fBody); the rest get one when the data has 2+ bodies
  const BODIES = { hatchback: "Hatchback / liftback", wagon: "Kombi", sedan: "Sedan" };
  const bodyCount = tally(ALL.filter((d) => BODIES[d.body]), (d) => d.body);
  const ownBody = $("fBody") && !$("fBody").hidden;
  const bodies = [...bodyCount].filter(([, c]) => c >= 5).sort((a, b) => b[1] - a[1]);
  const showBody = !ownBody && bodies.length >= 2;

  const maxInput = $("fMax");
  if (maxInput) { maxInput.placeholder = "Cena do €"; maxInput.title = "Najvyššia cena (s DPH)"; }
  const html =
    `<select id="fvYearFrom" title="Rok výroby od">${yearOpts("Rok od")}</select>` +
    `<select id="fvYearTo" title="Rok výroby do">${yearOpts("Rok do")}</select>` +
    `<input id="fvPriceMin" type="number" placeholder="Cena od €" step="500" min="0" title="Najnižšia cena (s DPH)" style="width:110px">`;
  if (maxInput) maxInput.insertAdjacentHTML("beforebegin", html);
  else bar.insertAdjacentHTML("afterbegin", html);
  const more =
    `<select id="fvKm" title="Najviac najazdených km"><option value="">Nájazd – všetky</option>${kms.map((k) => `<option value="${k}">do ${fmt(k)} km</option>`).join("")}</select>` +
    (fuels.length > 1 ? `<select id="fvFuel" title="Palivo"><option value="">Všetky palivá</option>${fuels.map((f) => `<option>${esc(f)}</option>`).join("")}</select>` : "") +
    (showTrim ? `<select id="fvTrim" title="Výbava – úroveň (najnižšia až najvyššia) je porovnateľná medzi značkami">${trimOpts()}</select>` : "") +
    (showBody ? `<select id="fvBody" title="Karoséria"><option value="">Každá karoséria</option>${bodies.map(([k, c]) => `<option value="${k}">${BODIES[k]} · ${c}</option>`).join("")}<option value="none">neuvedená · ${ALL.length - bodies.reduce((a, [, c]) => a + c, 0)}</option></select>` : "") +
    (showGroups ? `<select id="fvGroup" title="Skupina motorov (farba v grafe)"><option value="">Všetky skupiny</option>${groups.map((g, i) => `<option value="${i}">${esc(g)}</option>`).join("")}</select>` : "") +
    `<select id="fvDisc" title="O koľko je auto lacnejšie ako férová cena"><option value="">Cena – všetky</option><option value="0">pod férovou cenou</option><option value="10">aspoň 10 % pod trhom</option><option value="20">aspoň 20 % pod trhom</option></select>` +
    `<input id="fvText" type="search" placeholder="Hľadať (výbava, mesto…)" title="Hľadá v názve inzerátu, motore a lokalite" style="width:170px">` +
    `<label class="fv-check"><input id="fvPick" type="checkbox"> len odporúčané</label>` +
    `<button type="button" id="fvReset" class="fv-reset">Zrušiť filtre</button>`;
  const count = $("count");
  if (count) count.insertAdjacentHTML("beforebegin", more);
  else bar.insertAdjacentHTML("beforeend", more);

  // the bar stays where it was – right above the ranking – and also drives the chart; the chart gets a pointer to it
  const chart = $("chartWrap");
  const box = document.createElement("div");
  box.className = "fv-filters";
  box.id = "filtre";
  bar.before(box);
  box.innerHTML = `<div class="fv-head"><b>Filtre</b><span>platia pre rebríček aj graf vyššie</span></div>`;
  box.appendChild(bar);
  const note = document.createElement("div");
  note.className = "fv-note";
  chart?.before(note);

  document.head.insertAdjacentHTML("beforeend", `<style id="fv-filters-css">
.fv-filters{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 14px 4px;margin:24px 0 8px}
.fv-filters .fv-head{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;margin-bottom:8px}
.fv-filters .fv-head span{color:var(--muted);font-size:13px}
.fv-filters .filters{margin-bottom:8px}
.fv-filters .filters .count{flex-basis:100%;margin-left:0}
.fv-check{display:inline-flex;gap:6px;align-items:center;font-size:13px;color:var(--text-2,var(--text));white-space:nowrap}
.fv-reset{background:none;border:1px solid var(--border);color:var(--text);border-radius:8px;padding:6px 10px;font:inherit;font-size:13px;cursor:pointer}
.fv-reset:hover{background:var(--surface-2,var(--surface))}
.fv-note{color:var(--muted);font-size:13px;margin:0 0 8px}
.fv-note a{color:inherit}
.fv-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--muted);font-size:14px;pointer-events:none}
@media (max-width:600px){.fv-filters .filters select,.fv-filters .filters input[type=number],.fv-filters .filters input[type=search]{flex:1 1 calc(50% - 8px);min-width:0;width:auto!important}}
</style>`);

  // --- filtering --------------------------------------------------------------------------------------------------
  const val = (id) => ($(id) ? $(id).value : "");
  const num = (id) => { const v = parseFloat(val(id)); return Number.isFinite(v) ? v : null; };
  // ?inzerat=<id>: the home page lookup ("je tvoj inzerát v analýze?") – show only that ad until the visitor clears it
  let focus = null;
  try { focus = new URLSearchParams(location.search).get("inzerat"); } catch { /* no URL */ }
  if (focus && !ALL.some((d) => String(d.id) === focus || (d.also_listed || []).some((a) => String(a.id) === focus))) focus = null;
  const isFocus = (d) => String(d.id) === focus || (d.also_listed || []).some((a) => String(a.id) === focus);
  if (focus) {
    box.insertAdjacentHTML("afterbegin", `<div class="fv-focus">Zobrazujeme inzerát, ktorý si hľadal. <button type="button" id="fvFocusOff" class="fv-reset">Zobraziť všetky inzeráty</button></div>`);
    document.head.insertAdjacentHTML("beforeend", "<style>.fv-focus{display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:#EEF2FD;border-radius:10px;padding:10px 12px;margin:0 0 10px;font-weight:600}</style>");
    $("fvFocusOff").addEventListener("click", () => { focus = null; box.querySelector(".fv-focus")?.remove(); apply(); });
  }
  function matches(d) {
    if (focus && !isFocus(d)) return false;
    const yf = num("fvYearFrom"), yt = num("fvYearTo"), pmin = num("fvPriceMin"), pmax = num("fMax"), km = num("fvKm"), disc = num("fvDisc");
    const fuel = val("fvFuel"), grp = val("fvGroup"), q = norm(val("fvText")).trim();
    if (yf != null && !(d.year >= yf)) return false;
    if (yt != null && !(d.year <= yt)) return false;
    if (pmin != null && !(d.price_gross >= pmin)) return false;
    if (pmax != null && !(d.price_gross <= pmax)) return false;
    if (km != null && !(d.km <= km)) return false;
    if (disc != null && !(d.discount_pct > disc || (disc > 0 && d.discount_pct >= disc))) return false;
    if (fuel && fuelOf(d) !== fuel) return false;
    const tv = val("fvTrim"), bv = val("fvBody");
    if (tv === "none" ? d.trim : tv.startsWith("t") ? d.tier !== Number(tv.slice(1)) : tv.startsWith("n:") && d.trim !== tv.slice(2)) return false;
    if (bv === "none" ? bodyCount.has(d.body) : bv && d.body !== bv) return false;
    if (grp !== "" && String(d.cg) !== grp) return false;
    if ($("fvPick")?.checked && !d.pick) return false;
    if (q && !q.split(/\s+/).every((w) => norm(`${d.title} ${d.trim ?? ""} ${d.eg ?? ""} ${d.engine ?? ""} ${d.location ?? ""}`).includes(w))) return false;
    // the report's own filters (engine, gearbox, seller, portal, body, origin) – same rules as its renderTable
    const en = val("fEngine"), tr = val("fTrans"), se = val("fSeller"), so = val("fSource"), og = val("fOrigin"), bo = val("fBody");
    if (en && d.eg !== en) return false;
    if (tr && d.transmission !== tr) return false;
    if (se && d.seller_type === "dealer") return false;
    if (so && !(d.source === so || (d.also_listed || []).some((a) => a.source === so))) return false;
    if (og && d.origin !== og) return false;
    if (bo && d.body !== bo) return false;
    return true;
  }
  const active = () => [...box.querySelectorAll("select, input")].filter((el) => (el.type === "checkbox" ? el.checked : el.value !== "")).length;

  let drawing = false;
  function apply(first) {
    if (drawing) return;
    drawing = true;
    const rows = ALL.filter(matches);
    // on load the report has already drawn everything – redrawing a big one (Octavia: 4 000+ ads) costs seconds
    const skipDraw = first === true && rows.length === ALL.length;
    data.length = 0;
    data.push(...rows);
    const wrap = $("chartWrap");
    wrap?.querySelector(".fv-empty")?.remove();
    const plotted = rows.filter((d) => d.km && d.price_gross).length;
    try {
      if (skipDraw) { /* already drawn */ } else if (typeof drawChart === "function") { // eslint-disable-line no-undef
        if (plotted) drawChart(); // eslint-disable-line no-undef
        else { const svg = $("chart"); if (svg) svg.innerHTML = ""; }
      }
    } catch (e) { console.warn("chart", e); }
    if (wrap && !plotted) {
      if (getComputedStyle(wrap).position === "static") wrap.style.position = "relative";
      wrap.insertAdjacentHTML("beforeend", `<div class="fv-empty">Filtrom nezodpovedá žiadny inzerát</div>`);
    }
    if (!skipDraw) try { renderTable(); } catch (e) { console.warn("table", e); } // eslint-disable-line no-undef
    try { window.fvOnFilter?.(rows); } catch (e) { console.warn("map", e); } // report-map.js
    const n = active();
    if (count) count.textContent = `Zobrazených ${fmt(rows.length)} z ${fmt(ALL.length)} inzerátov` + (n ? ` · aktívne filtre: ${n}` : "");
    note.innerHTML = n
      ? `Zobrazených ${fmt(rows.length)} z ${fmt(ALL.length)} inzerátov podľa <a href="#filtre">filtrov pri rebríčku</a>.`
      : `Filtre (rok, cena, nájazd, palivo…) nájdeš <a href="#filtre">pri kompletnom rebríčku</a> – platia aj pre tento graf.`;
    drawing = false;
    save();
  }

  // the filters of each analysis are remembered in this browser (also after closing it) and restored on the next visit
  const KEY = "oa-report-filters:" + ((location.pathname.match(/\/reports\/([a-z0-9-]+?)(?:-analyza)?\.html$/) || [])[1] || location.pathname);
  const fields = () => [...box.querySelectorAll("select[id], input[id]")];
  function save() {
    const state = {};
    for (const el of fields()) {
      const v = el.type === "checkbox" ? el.checked : el.value;
      if (v !== "" && v !== false) state[el.id] = v;
    }
    try {
      if (Object.keys(state).length) localStorage.setItem(KEY, JSON.stringify(state));
      else localStorage.removeItem(KEY);
    } catch { /* not remembered */ }
  }
  function restore() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return; }
    if (!saved || typeof saved !== "object") return;
    for (const el of fields()) {
      if (!(el.id in saved)) continue;
      const v = saved[el.id];
      if (el.type === "checkbox") el.checked = v === true;
      // a value that no longer exists (e.g. a year or engine group gone after a refresh) is skipped
      else if (el.tagName !== "SELECT" || [...el.options].some((o) => o.value === String(v))) el.value = String(v);
    }
  }
  box.querySelectorAll("select, input").forEach((el) => el.addEventListener("input", () => apply()));
  $("fvPick")?.addEventListener("change", () => apply());
  $("fvReset").addEventListener("click", () => {
    box.querySelectorAll("select, input").forEach((el) => { if (el.type === "checkbox") el.checked = false; else el.value = ""; });
    apply();
  });
  if (!focus) restore(); // a looked-up ad (?inzerat=) must not be hidden by filters remembered from an earlier visit
  apply(true);
})();
