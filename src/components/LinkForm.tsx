"use client";

import Link from "next/link";
import { useState } from "react";

type Item = { slug: string; name: string; brand: string; model: string };
type Ad = {
  title: string; url: string; price: number; year: number; km: number; engine?: string; trim?: string | null;
  fair?: number; discount?: number; verdict?: string; pick?: string | null; flags?: string[];
};
type Hit = { slug: string; name: string; date: string | null; locked: boolean; ad: Ad };
type Result =
  | { kind: "invalid" }
  | { kind: "loading" }
  | { kind: "found"; hits: Hit[] }
  | { kind: "missing"; item?: Item; unsupported?: boolean; offline?: boolean };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const eur = (n: number) => `${Math.round(n).toLocaleString("sk-SK")} €`;
const fmtDate = (d: string | null) => (d ? d.split("-").reverse().map(Number).join(". ") : "");

/** The model analysis whose brand and model both appear in the ad's address (bazoš and most portals put them in the URL). */
function matchModel(url: string, items: Item[]): Item | undefined {
  const u = `-${norm(url)}-`;
  let best: Item | undefined;
  let bestLen = 0;
  for (const it of items) {
    const model = norm(it.model).replace(/^-|-$/g, "");
    const brand = norm(it.brand).replace(/^-|-$/g, "");
    if (!model || !u.includes(`-${model}-`)) continue;
    const len = model.length + (u.includes(`-${brand}-`) ? 100 : 0);
    if (len > bestLen) {
      best = it;
      bestLen = len;
    }
  }
  return best;
}

function HitCard({ h }: { h: Hit }) {
  const a = h.ad;
  const facts = [a.year, a.km ? `${a.km.toLocaleString("sk-SK")} km` : null, a.engine, a.trim ? `výbava ${a.trim}` : null].filter(Boolean);
  const d = a.discount ?? 0;
  return (
    <div className="lookup-hit">
      <p className="lookup-head">
        ✓ Tento inzerát máme v analýze <strong>{h.name}</strong>
        {h.date && <> (údaje z {fmtDate(h.date)})</>}
      </p>
      <p className="lookup-title">
        <a href={a.url} target="_blank" rel="noopener">
          {a.title}
        </a>
        {a.pick && <span className="pill signal">odporúčaná ponuka</span>}
      </p>
      <p className="lookup-facts">{facts.join(" · ")}</p>
      {h.locked ? (
        <p className="lookup-locked">
          Cena v inzeráte <strong>{eur(a.price)}</strong>. Férovú cenu tohto auta a jeho porovnanie s trhom nájdeš v prémiovej analýze{" "}
          <Link href={`/analyza/${h.slug}/`}>{h.name} →</Link>
        </p>
      ) : (
        <>
          <div className="lookup-nums">
            <div>
              <span className="k">Cena v inzeráte</span>
              <span className="v">{eur(a.price)}</span>
            </div>
            <div>
              <span className="k">Férová cena</span>
              <span className="v">{eur(a.fair ?? 0)}</span>
            </div>
            <div className={d >= 0 ? "good" : "bad"}>
              <span className="k">{d >= 0 ? "Lacnejšie ako trh" : "Drahšie ako trh"}</span>
              <span className="v">
                {Math.abs(d).toLocaleString("sk-SK")} % {d >= 0 ? "pod trhom" : "nad trhom"}
              </span>
            </div>
          </div>
          {a.verdict && <p className="lookup-verdict">Hodnotenie: {a.verdict}</p>}
          {!!a.flags?.length && (
            <ul className="lookup-flags">
              {a.flags.map((f) => (
                <li key={f}>⚠ {f}</li>
              ))}
            </ul>
          )}
          <Link className="lookup-go" href={`/analyza/${h.slug}/`}>
            Porovnať s ostatnými autami v analýze {h.name} →
          </Link>
        </>
      )}
    </div>
  );
}

/** "Is my ad in your analyses?" – looks the ad up in the index of every rated ad (api/inzerat.js). */
export default function LinkForm({ items }: { items: Item[] }) {
  const [result, setResult] = useState<Result | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("link") || "").trim();
    if (!/^https?:\/\/\S+\.\S+/.test(value)) {
      setResult({ kind: "invalid" });
      return;
    }
    const item = matchModel(value, items);
    setResult({ kind: "loading" });
    try {
      const r = await fetch(`/api/inzerat?url=${encodeURIComponent(value)}`, { credentials: "same-origin" });
      if (r.status === 400) return setResult({ kind: "missing", item, unsupported: true });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      setResult(j.found ? { kind: "found", hits: j.results } : { kind: "missing", item });
    } catch {
      setResult({ kind: "missing", item, offline: true });
    }
  }

  return (
    <form id="inzerat" className="oa-start oa-lookup" onSubmit={submit} noValidate>
      <label htmlFor="link">Alebo vlož odkaz na inzerát a zisti, či ho máme v analýze</label>
      <div className="row">
        <input id="link" name="link" type="url" inputMode="url" autoComplete="off" placeholder="https://auto.bazos.sk/inzerat/…" />
        <button type="submit" className="secondary" data-analytics-action="ad_lookup" disabled={result?.kind === "loading"}>
          {result?.kind === "loading" ? "Hľadám…" : "Overiť inzerát"}
        </button>
      </div>
      {result === null && (
        <p className="hint">Inzeráty z bazoša, autobazar.eu a bazar.sk. Uvidíš férovú cenu auta a o koľko je pod trhom alebo nad ním.</p>
      )}
      {result?.kind === "invalid" && (
        <p className="notice" role="alert">
          Vlož celý odkaz na inzerát, napríklad https://auto.bazos.sk/inzerat/…
        </p>
      )}
      {result?.kind === "found" && (
        <div role="status">
          {result.hits.map((h) => (
            <HitCard key={h.slug} h={h} />
          ))}
        </div>
      )}
      {result?.kind === "missing" && (
        <p className="notice" role="status">
          {result.unsupported
            ? "Zatiaľ vieme overiť inzeráty z bazoša, autobazar.eu a bazar.sk."
            : result.offline
              ? "Vyhľadanie inzerátu sa teraz nepodarilo."
              : "Tento inzerát v našich analýzach nie je – môže byť nový (analýzy obnovujeme priebežne), mimo rozsahu analýzy (rok, cena, karoséria) alebo bez roku či kilometrov v texte."}{" "}
          {result.item ? (
            <>
              Porovnaj ho s trhom v analýze <Link href={`/analyza/${result.item.slug}/`}>{result.item.name} →</Link>
            </>
          ) : (
            <>
              Nájdi svoj model v <a href="#analyzy">analýzach férových cien</a>.
            </>
          )}
        </p>
      )}
    </form>
  );
}
