/* OverAuto – the ranking shows 100 ads at a time, injected into every report by sync-reports.mjs.
 *
 * Big markets have thousands of ads (Octavia 5 500 rows ≈ 300 000 px): drawing them all froze the page, and inside
 * the analysis page the frame grew to that height. The head of the report hides rows after the 100th from the very
 * first render (class fv-limit0, before any script here runs); this script takes over with "show more" buttons.
 * Every new render of the table (filter, sort) starts again at 100. "</script" can't occur inside this file.
 */
(() => {
  const root = document.documentElement;
  const tbody = document.querySelector("#tbl tbody");
  if (!tbody) { root.classList.remove("fv-limit0"); return; }
  const STEP = 100;
  let limit = STEP;
  const style = document.createElement("style");
  document.head.appendChild(style);
  const table = document.getElementById("tbl");
  const box = document.createElement("div");
  box.className = "fv-more";
  box.innerHTML = '<button type="button" class="fv-more-btn"></button><button type="button" class="fv-all-btn"></button>';
  (table.closest(".table-scroll") || table).after(box);
  const [more, all] = box.querySelectorAll("button");
  const update = () => {
    const n = tbody.children.length;
    const left = n - limit;
    style.textContent = left > 0 ? `#tbl tbody tr:nth-child(n+${limit + 1}){display:none}` : "";
    box.hidden = left <= 0;
    more.textContent = `Zobraziť ďalších ${Math.min(STEP, left)}`;
    all.textContent = `Zobraziť všetky (${n.toLocaleString("sk-SK")})`;
  };
  more.addEventListener("click", () => { limit += STEP; update(); });
  all.addEventListener("click", () => { limit = Infinity; update(); });
  new MutationObserver(() => { limit = STEP; update(); }).observe(tbody, { childList: true });
  update();
  root.classList.remove("fv-limit0");
})();
