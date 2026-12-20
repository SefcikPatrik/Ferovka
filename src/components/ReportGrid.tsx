"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatDate, formatNum, photosFor, type Report } from "@/lib/reports";
import { isFree } from "@/lib/access";
import { hasAccess, useAllFree, useUser } from "@/lib/account";
import { LockIcon } from "@/components/LockedReport";

const DAY = 86_400_000;
const FRESH_DAYS = 7; // "Nová"
const STALE_DAYS = 30; // "Staršie údaje" – ceny na trhu sa medzitým zmenili

type Period = "" | "7" | "30" | "old" | `d:${string}`;
type Sort = "new" | "old" | "name";
const FILTERS_KEY = "oa-catalog-filters";

const ageDays = (iso: string, now: number) => Math.floor((now - new Date(`${iso}T00:00:00`).getTime()) / DAY);

function ageLabel(days: number) {
  if (days <= 0) return "dnes";
  if (days === 1) return "včera";
  if (days < 30) return `pred ${days} dňami`;
  const m = Math.floor(days / 30);
  return m === 1 ? "pred mesiacom" : `pred ${m} mesiacmi`;
}

function Freshness({ date, now }: { date: string; now: number | null }) {
  if (now === null) return <span className="date">{formatDate(date)}</span>;
  const d = ageDays(date, now);
  const cls = d <= FRESH_DAYS ? "fresh" : d > STALE_DAYS ? "stale" : "mid";
  const text = d <= FRESH_DAYS ? "Nová" : d > STALE_DAYS ? "Staršie údaje" : "Aktuálna";
  return (
    <span className="date" title={`Analýza z ${formatDate(date)}`}>
      <span className={`badge ${cls}`}>{text}</span>
      {formatDate(date)} · {ageLabel(d)}
    </span>
  );
}

/** Without paid access only the free analyses are listed; a paying customer sees the whole catalogue. */
export default function ReportGrid({ reports: all }: { reports: Report[] }) {
  // "now" only on the client, so the static HTML does not freeze the age at build time
  const [now, setNow] = useState<number | null>(null);
  const user = useUser();
  const unlocked = hasAccess(user);
  const promo = useAllFree(); // all analyses free for now (access.json allFreeUntil)
  useEffect(() => setNow(Date.now()), []);
  const reports = useMemo(() => (unlocked ? all : all.filter((r) => isFree(r.slug))), [all, unlocked]);
  const lockedCount = all.length - all.filter((r) => isFree(r.slug)).length;

  const [period, setPeriod] = useState<Period>("");
  const [brandSaved, setBrand] = useState("");
  const [modelSaved, setModel] = useState("");
  const [sort, setSort] = useState<Sort>("new");
  // at most PAGE cards at once – the whole catalogue (278 photos) made Chrome on phones crash ("Táto stránka sa nedá otvoriť")
  const PAGE = 24;
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [period, brandSaved, modelSaved, sort]);

  // the filters survive a visit to an analysis and closing the browser (localStorage); restored after hydration
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FILTERS_KEY) || "null");
      if (saved && typeof saved === "object") {
        if (typeof saved.period === "string") setPeriod(saved.period as Period);
        if (typeof saved.brand === "string") setBrand(saved.brand);
        if (typeof saved.model === "string") setModel(saved.model);
        if (saved.sort === "new" || saved.sort === "old" || saved.sort === "name") setSort(saved.sort);
      }
    } catch {
      /* no storage – start with the defaults */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(FILTERS_KEY, JSON.stringify({ period, brand: brandSaved, model: modelSaved, sort }));
    } catch {
      /* the filters just won't be remembered */
    }
  }, [restored, period, brandSaved, modelSaved, sort]);

  const brands = useMemo(() => [...new Set(reports.map((r) => r.brand))].sort((a, b) => a.localeCompare(b, "sk")), [reports]);
  const models = useMemo(
    () => [...new Set(reports.filter((r) => !brands.includes(brandSaved) || r.brand === brandSaved).map((r) => r.model))].sort((a, b) => a.localeCompare(b, "sk")),
    [reports, brands, brandSaved],
  );
  const brand = brands.includes(brandSaved) ? brandSaved : "";
  const model = models.includes(modelSaved) ? modelSaved : "";
  const dates = useMemo(() => [...new Set(reports.map((r) => r.date))].sort().reverse(), [reports]);

  const shown = reports
    .filter((r) => !brand || r.brand === brand)
    .filter((r) => !model || r.model === model)
    .filter((r) => {
      if (!period) return true;
      if (period.startsWith("d:")) return r.date === period.slice(2);
      if (now === null) return true;
      const d = ageDays(r.date, now);
      return period === "old" ? d > STALE_DAYS : d <= Number(period);
    })
    .sort((a, b) =>
      // logged-out visitors see the free analyses first in the default order
      (sort === "new" && user !== undefined && !unlocked ? Number(isFree(b.slug)) - Number(isFree(a.slug)) : 0) ||
      (sort === "name"
        ? `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`, "sk")
        : (sort === "new" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.name.localeCompare(b.name, "sk")),
    );

  const active = Boolean(period || brand || model || sort !== "new");
  const reset = () => {
    setPeriod("");
    setBrand("");
    setModel("");
    setSort("new");
  };

  return (
    <>
      <div className="section-head" data-reveal>
        <div>
          <h2>Férové ceny podľa modelu</h2>
          <p>Každá analýza obsahuje odporúčané ponuky, porovnanie motorov a kompletný rebríček inzerátov.</p>
          {!unlocked && (
            <p className="access-note">
              <b>Zadarmo vidíš {reports.length} analýz.</b> Ďalších {lockedCount} modelov odomkneš na 30 dní
              za 5 € – <Link href="/ucet/">{user ? "odomknúť" : "prihlásiť sa a odomknúť"}</Link>.
            </p>
          )}
        </div>
      </div>

      <div className="filterbar" data-reveal role="search" aria-label="Filtrovanie analýz">
        <label className="field">
          <span>Kedy bola spravená</span>
          <select data-analytics-filter="period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="">Kedykoľvek</option>
            <option value="7">Nové – posledných 7 dní</option>
            <option value="30">Posledných 30 dní</option>
            <option value="old">Staršie ako 30 dní</option>
            <optgroup label="Konkrétny deň">
              {dates.map((d) => (
                <option key={d} value={`d:${d}`}>
                  {formatDate(d)} ({reports.filter((r) => r.date === d).length})
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="field">
          <span>Značka</span>
          <select
            data-analytics-filter="brand"
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              setModel("");
            }}
          >
            <option value="">Všetky značky</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b === "Porovnanie" ? "Porovnania modelov" : b}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Model</span>
          <select data-analytics-filter="model" value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">{brand ? `Všetky modely (${brand})` : "Všetky modely"}</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Zoradiť</span>
          <select data-analytics-filter="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="new">Najnovšie hore</option>
            <option value="old">Najstaršie hore</option>
            <option value="name">Podľa názvu</option>
          </select>
        </label>
        <div className="filter-meta">
          <span>
            {shown.length} z {reports.length}
          </span>
          {active && (
            <button type="button" className="linkbtn" data-analytics-action="reset_filters" onClick={reset}>
              Zrušiť filtre
            </button>
          )}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="empty">
          Pre tento výber nemáme žiadnu analýzu.{" "}
          <button type="button" className="linkbtn" data-analytics-action="reset_filters" onClick={reset}>
            Zobraziť všetky
          </button>
        </div>
      ) : (
        <div className="grid">
          {shown.slice(0, limit).map((r, i) => {
            const photos = photosFor(r);
            return (
              <Link
                key={`${r.slug}|${period}|${brand}|${model}|${sort}`} // new key = replay the entrance animation after filtering
                href={`/analyza/${r.slug}/`}
                className={`rcard${r.kind === "comparison" ? " feature" : ""}`}
                style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}
              >
                <div className={`rimg${photos.length > 1 ? " collage" : ""}`}>
                  {photos.map((p) => (
                    <img
                      key={p.src}
                      // small 640 px thumbnail (full photos are up to 1280 px / 300 kB – 278 of them crashed Chrome on phones)
                      src={p.src.replace(/^\/img\//, "/img/t/").replace(/\.(png|webp|jpeg)$/i, ".jpg")}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const im = e.currentTarget;
                        if (!im.dataset.full) { im.dataset.full = "1"; im.src = p.src; } // no thumbnail yet → full photo
                      }}
                    />
                  ))}
                  <span className="rimg-brand">{r.kind === "comparison" ? "Porovnanie modelov" : r.brand}</span>
                  {isFree(r.slug) || promo ? (
                    <span className="access-tag free">Zadarmo</span>
                  ) : (
                    user !== undefined &&
                    !unlocked && (
                      <span className="access-tag locked">
                        <LockIcon /> Prémiová
                      </span>
                    )
                  )}
                </div>
                <div className="rbody">
                  <Freshness date={r.date} now={now} />
                  {r.history && (
                    <div className="sub">
                      {r.history.active_count > 0
                        ? `${r.history.active_count} ponúk videných ${formatDate(r.history.as_of)} · ${r.history.new_count} novo zachytených`
                        : "Dostupnosť ponúk čaká na nové overenie"}
                    </div>
                  )}
                  <h3>{r.name}</h3>
                  {isFree(r.slug) ? (
                    <>
                      <p>{r.blurb || r.summary}</p>
                      <div className="meta">
                        <div>
                          <div className="v">{r.ads ? formatNum(r.ads) : "–"}</div>
                          <div className="l">inzerátov</div>
                        </div>
                        <div>
                          <div className="v">{r.median ?? "3 modely"}</div>
                          <div className="l">{r.median ? "medián ceny" : "v porovnaní"}</div>
                        </div>
                        <div>
                          <div className="v">{r.r2 ?? "✓"}</div>
                          <div className="l">{r.r2 ? "presnosť modelu" : "odporúčanie"}</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <p>{r.blurb || r.summary}</p>
                      {!promo && !unlocked && <p className="premium-note">Odomkneš ju spolu so všetkými ostatnými na 30 dní za 5 €.</p>}
                    </>
                  )}
                  <span className="go">
                    {isFree(r.slug) || unlocked ? "Otvoriť analýzu" : "Odomknúť analýzu"} <span className="arrow">→</span>
                  </span>
                </div>
              </Link>
            );
          })}
          {!unlocked && !active && (
            <Link href="/ucet/" className="rcard unlock-card">
              <div className="rbody">
                <span className="lock-pill">
                  <LockIcon /> Ďalších {lockedCount} modelov
                </span>
                <h3>Škoda, Volkswagen, Audi, Ford, Renault a ďalšie</h3>
                <p>
                  Zaregistruj sa, zaplať 5 € a na 30 dní uvidíš analýzy všetkých {all.length} modelov – odporúčané ponuky,
                  porovnanie motorov a kompletný rebríček inzerátov.
                </p>
                <span className="go">
                  Odomknúť všetky modely za 5 € <span className="arrow">→</span>
                </span>
              </div>
            </Link>
          )}
        </div>
      )}
      {shown.length > limit && (
        <div className="more-row">
          <button type="button" className="btn ghost" onClick={() => setLimit((n) => n + 48)}>
            Zobraziť ďalšie ({shown.length - limit})
          </button>
        </div>
      )}
    </>
  );
}
