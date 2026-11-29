import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mark } from "@/components/Logo";
import ReportFrame from "@/components/ReportFrame";
import { formatDate, formatNum, getReport, photosFor, reports } from "@/lib/reports";
import FeedbackForm from "@/components/FeedbackForm";
import LockedReport, { LockIcon } from "@/components/LockedReport";
import AccountLink from "@/components/AccountLink";
import { isFree } from "@/lib/access";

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
  const title = `${r.name} – férová cena ojazdeného auta a výhodné ponuky`;
  const description = shorten(
    `${r.name} z druhej ruky: férová cena podľa roku, nájazdu a motora${r.ads ? ` z ${formatNum(r.ads)} inzerátov` : ""}, ` +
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
            {free ? (
              <span className="chip-stat">Zadarmo</span>
            ) : (
              <span className="chip-stat">
                <LockIcon /> Prémiová
              </span>
            )}
            {r.ads && <span className="chip-stat">{formatNum(r.ads)} inzerátov</span>}
            {r.median && <span className="chip-stat">medián {r.median}</span>}
            {r.r2 && <span className="chip-stat">presnosť modelu {r.r2}</span>}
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
          <h2 id="about-title">Ako sme analyzovali ceny – {r.name}</h2>
          {r.summary && <p>{r.summary}</p>}
          <p>
            Férovú cenu počítame pre každé auto zvlášť podľa roku výroby, nájazdu, motora, prevodovky a karosérie z
            porovnania so všetkými podobnými inzerátmi na slovenskom trhu. Ponuky výrazne pod férovou cenou prečítame a
            upozorníme na podozrivé – napríklad stočené kilometre, havarované autá alebo ceny len pri financovaní.
          </p>
          <p>
            <Link href="/#analyzy">Analýzy ďalších modelov →</Link>
          </p>
        </div>
      </section>
      <FeedbackForm context={`/analyza/${r.slug}/`} />
    </>
  );
}
