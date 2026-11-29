/* OverAuto – map of the ads at the top of every model report, injected by sync-reports.mjs.
 *
 * Every ad with a known town (d.geo = [lat, lon] from geo.mjs) is one dot: blue = below the fair price, orange = above,
 * a dark ring = recommended offer. Dots of one town are spread a little and grouped into numbered clusters when zoomed
 * out. A click shows price, fair price and the link to the ad. report-filters.js calls window.fvOnFilter(rows) after
 * every filter change, so the map shows the same ads as the chart and the ranking. "</script" can't occur in this file.
 */
(() => {
  let ALL;
  try { ALL = DATA; } catch { return; } // eslint-disable-line no-undef
  if (!Array.isArray(ALL) || !ALL.length || !ALL.some((d) => Array.isArray(d.geo))) return;
  ALL = ALL.slice();
  const anchor = document.querySelector("main h2");
  if (!anchor) return;

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (n) => Math.round(n).toLocaleString("sk-SK");
  const onMap = (rows) => rows.filter((d) => Array.isArray(d.geo));

  const sec = document.createElement("section");
  sec.className = "fv-map";
  sec.innerHTML = `<h2>Kde sa autá predávajú</h2>
<p class="section-lead" id="fvMapLead"></p>
<div class="fv-map-legend"><span><i style="background:#1E4ED8"></i>pod férovou cenou</span><span><i style="background:#F26A1B"></i>nad férovou cenou</span><span><i class="ring"></i>odporúčaná ponuka</span></div>
<div id="fvMap" role="region" aria-label="Mapa inzerátov"></div>`;
  anchor.before(sec);
  document.head.insertAdjacentHTML("beforeend", `<style id="fv-map-css">
.fv-map{margin:8px 0 32px}
#fvMap{height:440px;border-radius:14px;border:1px solid var(--border);overflow:hidden;background:#EFEDE7;z-index:0}
.fv-map-legend{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;color:var(--muted);margin:0 0 8px}
.fv-map-legend i{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px}
.fv-map-legend i.ring{background:#fff;border:2.5px solid #14161A;box-sizing:border-box}
.fv-pop{font:13px/1.45 Inter,system-ui,sans-serif;color:#14161A;min-width:200px}
.fv-pop a{color:#1E4ED8;font-weight:600}
.fv-pop .n{display:flex;gap:10px;margin:6px 0 2px}
.fv-pop .n b{font-size:15px}
.fv-pop .g{color:#1E4ED8;font-weight:600}.fv-pop .o{color:#C2410C;font-weight:600}
.fv-pop .s{color:#4A4F57}
.marker-cluster{background:rgba(20,22,26,.2);border-radius:50%;background-clip:padding-box}
.marker-cluster div{width:30px;height:30px;margin:5px 0 0 5px;border-radius:50%;background:#14161A;color:#F7F6F2;text-align:center;font:600 12px/30px Inter,system-ui,sans-serif}
.marker-cluster span{line-height:30px}
#fvMap img{max-width:none!important;max-height:none!important}
@media (max-width:600px){#fvMap{height:360px}}
</style>`);

  // several ads from one town: a fixed small offset per ad (≈ up to 1.5 km) so they don't sit on one pixel
  const jitter = (d) => {
    let h = 0;
    for (const c of String(d.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const a = (h % 360) * (Math.PI / 180), r = ((h >>> 9) % 100) / 100 * 0.012;
    return [d.geo[0] + Math.sin(a) * r, d.geo[1] + Math.cos(a) * r * 1.5];
  };
  const popup = (d) => {
    const disc = d.discount_pct || 0;
    const facts = [d.year, d.km ? `${fmt(d.km)} km` : "", d.trim ? `výbava ${d.trim}` : "", d.location].filter(Boolean).map(esc).join(" · ");
    return `<div class="fv-pop"><a href="${esc(d.url)}" target="_blank" rel="noopener" data-fv-ad>${esc(d.title)} ↗</a>
<div class="n"><span>Cena <b>${fmt(d.price_gross)} €</b></span><span>Férová <b>${fmt(d.fair_price)} €</b></span></div>
<div class="${disc >= 0 ? "g" : "o"}">${Math.abs(disc).toLocaleString("sk-SK")} % ${disc >= 0 ? "pod trhom" : "nad trhom"}${d.pick ? " · odporúčaná ponuka" : ""}</div>
<div class="s">${facts}</div></div>`;
  };

  let map = null, layer = null, pending = ALL;
  const lead = (rows) => {
    const n = onMap(rows).length;
    document.getElementById("fvMapLead").textContent =
      `Na mape je ${fmt(n)} z ${fmt(rows.length)} inzerátov` + (rows.length > n ? " (ostatné majú v inzeráte len kraj alebo sú zo zahraničia)" : "") +
      ". Klikni na bodku – uvidíš cenu, férovú cenu a odkaz na inzerát. Filtre pri rebríčku platia aj pre mapu.";
  };
  function draw(rows) {
    pending = rows;
    lead(rows);
    if (!map) return;
    if (layer) map.removeLayer(layer);
    const L = window.L;
    layer = L.markerClusterGroup
      ? L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 38, disableClusteringAtZoom: 12, showCoverageOnHover: false, spiderfyOnMaxZoom: false })
      : L.layerGroup();
    for (const d of onMap(rows)) {
      const below = (d.discount_pct || 0) >= 0;
      L.circleMarker(jitter(d), {
        radius: d.pick ? 7 : 6, weight: d.pick ? 3 : 1.5, color: d.pick ? "#14161A" : "#FFFFFF",
        fillColor: below ? "#1E4ED8" : "#F26A1B", fillOpacity: 0.9,
      }).bindPopup(() => popup(d), { maxWidth: 280 }).addTo(layer);
    }
    layer.addTo(map);
  }
  window.fvOnFilter = draw;
  lead(ALL);

  // Leaflet + clustering from the CDN, loaded only for this map; without them the section is removed
  const load = (tag, attrs) => new Promise((ok, fail) => {
    const el = document.createElement(tag);
    Object.assign(el, attrs);
    el.onload = ok;
    el.onerror = fail;
    document.head.appendChild(el);
  });
  const CDN = "https://cdnjs.cloudflare.com/ajax/libs/";
  load("link", { rel: "stylesheet", href: `${CDN}leaflet/1.9.4/leaflet.min.css` });
  load("link", { rel: "stylesheet", href: `${CDN}leaflet.markercluster/1.5.3/MarkerCluster.min.css` });
  load("script", { src: `${CDN}leaflet/1.9.4/leaflet.min.js` })
    .then(() => load("script", { src: `${CDN}leaflet.markercluster/1.5.3/leaflet.markercluster.min.js` }).catch(() => null))
    .then(() => {
      const L = window.L;
      // whole zoom levels only (fractional ones leave seams between the tiles); tight bounds → zoom 7 on a desktop column
      map = L.map("fvMap", { scrollWheelZoom: false }).fitBounds([[47.8, 17.05], [49.5, 22.45]]);
      const fit = () => { map.invalidateSize(); if (map.getSize().x >= 960) map.setView([48.66, 19.68], 7); };
      setTimeout(fit, 300);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 16, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(map);
      map.on("popupopen", (e) => {
        const a = e.popup.getElement()?.querySelector("a[data-fv-ad]");
        a?.addEventListener("click", () => { try { window.FerovkaAnalytics?.listingClick(a.href, "map"); } catch { /* never block */ } });
      });
      draw(pending);
    })
    .catch(() => sec.remove());
})();
