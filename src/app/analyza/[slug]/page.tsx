import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mark } from "@/components/Logo";
import ReportFrame from "@/components/ReportFrame";
import { formatDate, formatNum, getReport, photosFor, reports } from "@/lib/reports";
import FeedbackForm from "@/components/FeedbackForm";
import LockedReport from "@/components/LockedReport";
import AccountLink from "@/components/AccountLink";
import AccessChip from "@/components/AccessChip";
import { isFree } from "@/lib/access";
import { pricesOf } from "@/lib/prices";
import partners from "@/data/partners.json";

type Props = { params: Promise<{ slug: string }> };

/** Google shows ~155 characters of a description – cut at a word boundary. */
const shorten = (s: string, max = 158) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, t.lastIndexOf(" ", max - 1)).replace(/[,;:–-]+$/, "") + "…";
};

export const dynamicParams = false;

export function generateStaticParams() {
  return reports.map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = getReport((await params).slug);
  if (!r) return {};
  const photo = photosFor(r)[0];
  const p = pricesOf(r.slug);
  const title = `${r.name}: cena ojazdeného auta podľa roku a výhodné ponuky`;
  const description = shorten(
    `${r.name} z druhej ruky${p?.median ? ` stojí najčastejšie okolo ${p.median}` : ""}. Férová cena podľa roku, nájazdu a motora` +
      `${p?.ads ? ` z ${formatNum(p.ads)} inzerátov` : ""}, ` +
      `najvýhodnejšie ponuky a podozrivo lacné autá na slovenskom trhu.`,
  );
  const url = `/analyza/${r.slug}/`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", url, title, description, ...(photo ? { images: [photo.src] } : {}) },
  };
}

export default async function ReportPage({ params }: Props) {
  const r = getReport((await params).slug);
  if (!r) notFound();
  const src = `/reports/${r.file}`;
  const photos = photosFor(r);
  const free = isFree(r.slug);
  const prices = pricesOf(r.slug);
  const siblings = reports.filter((x) => x.kind === "model" && x.brand === r.brand && x.slug !== r.slug).slice(0, 12);
  const vin = partners.vinReport;
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: `${r.name} – férová cena ojazdeného auta`,
        description: r.summary || undefined,
        datePublished: r.date,
        dateModified: r.date,
        inLanguage: "sk",
        image: photos[0] ? `https://overauto.eu${photos[0].src}` : undefined,
        mainEntityOfPage: `https://overauto.eu/analyza/${r.slug}/`,
        author: { "@type": "Organization", name: "OverAuto", url: "https://overauto.eu/" },
        publisher: { "@type": "Organization", name: "OverAuto", url: "https://overauto.eu/" },
        isAccessibleForFree: free,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Analýzy", item: "https://overauto.eu/" },
          { "@type": "ListItem", position: 2, name: r.name, item: `https://overauto.eu/analyza/${r.slug}/` },
        ],
      },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <header className="topbar viewer-bar">
        <div className="wrap">
          <Link href="/#analyzy" className="logo" aria-label="Späť na všetky analýzy">
            <Mark size={32} />
          </Link>
          <span className="sep" />
          <div className="viewer-title">
            <b>{r.name}</b>
            <span>
              {formatDate(r.date)}
              {r.ads ? ` · ${formatNum(r.ads)} inzerátov` : ""}
            </span>
          </div>
          <div className="viewer-actions">
            <Link className="btn ghost hide-sm" href="/#analyzy">
              ← Všetky analýzy
            </Link>
            <a className="btn ghost hide-sm" href={src} target="_blank" rel="noopener">
              Na celú obrazovku ↗
            </a>
            <AccountLink />
          </div>
        </div>
      </header>

      <section className={`vhero${photos.length > 1 ? " collage" : ""}`}>
        <div className="vhero-img">
          {photos.map((p) => (
            <img key={p.src} src={p.src} alt="" />
          ))}
        </div>
        <div className="hero-fx" aria-hidden="true">
          <span className="hero-grid" />
          <span className="hero-sweep" />
        </div>
        <div className="wrap vhero-text">
          <span className="eyebrow">{r.kind === "comparison" ? "Porovnanie modelov" : r.brand}</span>
          <h1>{r.name}</h1>
          <div className="chips">
            <span className="chip-stat">Analýza z {formatDate(r.date)}</span>
            <AccessChip free={free} />
          </div>
        </div>
        {photos.length > 0 && (
          <div className="photo-credit">
            Foto:{" "}
            {photos.map((p, i) => (
              <span key={p.src}>
                {i > 0 && " · "}
                <a href={p.source} target="_blank" rel="noopener">
                  {p.author}
                </a>
                , {p.license}
              </span>
            ))}{" "}
            (Wikimedia Commons)
          </div>
        )}
      </section>

      {free ? (
        <ReportFrame src={src} title={`Analýza ${r.name}`} />
      ) : (
        <LockedReport src={src} title={`Analýza ${r.name}`} name={r.name} />
      )}
      <section className="about-report" aria-labelledby="about-title">
        <div className="wrap">
          <h2 id="about-title">{prices ? `Koľko stojí ${r.name} podľa roku výroby` : `${r.name}: férová cena`}</h2>
          {prices ? (
            <table className="year-prices">
              <thead>
                <tr>
                  <th scope="col">Rok</th>
                  <th scope="col">Bežná cena</th>
                  <th scope="col">Bežný nájazd</th>
                  <th scope="col">Ponúk</th>
                </tr>
              </thead>
              <tbody>
                {prices.rows.map((y) => (
                  <tr key={y.year}>
                    <th scope="row">{y.year}</th>
                    <td>{formatNum(y.price)} €</td>
                    <td>{formatNum(y.km)} km</td>
                    <td>{y.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Počítame ju podľa roku, nájazdu, motora, prevodovky a karosérie z podobných inzerátov na slovenskom trhu.</p>
          )}
          {prices && <p className="year-note">Stredné hodnoty z inzerátov k {formatDate(r.date)}.</p>}
          {vin.url && (
            <p>
              Pred kúpou over históriu auta podľa VIN:{" "}
              <a href={vin.url} target="_blank" rel="sponsored noopener" data-analytics-action="partner_vin">
                {vin.name}
              </a>{" "}
              <span className="year-note">(reklamný odkaz, máme z neho províziu)</span>
            </p>
          )}
          {siblings.length > 0 && (
            <p>
              Ďalšie modely {r.brand}:{" "}
              {siblings.map((x, i) => (
                <span key={x.slug}>
                  {i > 0 && " · "}
                  <Link href={`/analyza/${x.slug}/`}>{x.model}</Link>
                </span>
              ))}
            </p>
          )}
          <p>
            <Link href="/#analyzy">Všetky analýzy →</Link>
          </p>
        </div>
      </section>
      <FeedbackForm context={`/analyza/${r.slug}/`} />
    </>
  );
}
