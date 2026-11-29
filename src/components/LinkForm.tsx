"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
  | { kind: "found"; hit: Hit }
  | { kind: "missing"; item?: Item; unsupported?: boolean; offline?: boolean };

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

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


/** "Is my ad in your analyses?" – looks the ad up in the index of every rated ad (api/inzerat.js). */
export default function LinkForm({ items }: { items: Item[] }) {
  const router = useRouter();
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
      if (!j.found) return setResult({ kind: "missing", item });
      // found: straight to the ranking of that analysis, filtered to this ad (ReportFrame + report-filters.js)
      const hit: Hit = j.results[0];
      setResult({ kind: "found", hit });
      router.push(`/analyza/${hit.slug}/?inzerat=${encodeURIComponent(j.key)}`);
    } catch {
      setResult({ kind: "missing", item, offline: true });
    }
  }

  return (
    <form id="inzerat" className="oa-start oa-lookup" onSubmit={submit} noValidate>
      <label htmlFor="link">Alebo vlož odkaz na inzerát – nájdeme ho v našich analýzach</label>
      <div className="row">
        <input id="link" name="link" type="url" inputMode="url" autoComplete="off" placeholder="https://auto.bazos.sk/inzerat/…" />
        <button type="submit" className="secondary" data-analytics-action="ad_lookup" disabled={result?.kind === "loading"}>
          {result?.kind === "loading" ? "Hľadám…" : "Nájsť inzerát"}
        </button>
      </div>
      {result === null && (
        <p className="hint">Inzeráty z bazoša, autobazar.eu a bazar.sk. Ak ho máme, otvoríme ho priamo v rebríčku analýzy s férovou cenou.</p>
      )}
      {result?.kind === "invalid" && (
        <p className="notice" role="alert">
          Vlož celý odkaz na inzerát, napríklad https://auto.bazos.sk/inzerat/…
        </p>
      )}
      {result?.kind === "found" && (
        <p className="notice" role="status">
          ✓ Inzerát máme v analýze {result.hit.name} – otváram ho v rebríčku…
        </p>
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
