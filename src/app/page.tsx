import Link from "next/link";
import Logo from "@/components/Logo";
import ModelPicker from "@/components/ModelPicker";
import LinkForm from "@/components/LinkForm";
import ReportGrid from "@/components/ReportGrid";
import AccountLink from "@/components/AccountLink";
import FeedbackForm from "@/components/FeedbackForm";
import WhenLocked from "@/components/WhenLocked";
import { FREE_SLUGS, isFree } from "@/lib/access";
import { allPhotos, getReport, reports, sample as homeSample } from "@/lib/reports";

export default function Home() {
  const photos = allPhotos();
  const options = reports
    .filter((r) => r.kind !== "comparison")
    .map((r) => ({ slug: r.slug, name: r.name, free: isFree(r.slug) }))
    .sort((a, b) => a.name.localeCompare(b.name, "sk"));
  const items = reports.filter((r) => r.kind !== "comparison").map(({ slug, name, brand, model }) => ({ slug, name, brand, model }));
  // the hero card shows a real free analysis (numbers of premium models are not in the public catalogue)
  const sample = getReport(homeSample.slug);
  return (
    <>
      <header className="oa-header">
        <div className="wrap">
          <Logo href="#top" />
          <nav className="oa-nav" aria-label="Hlavná navigácia">
            <a href="#ako">Ako to funguje</a>
            <a href="#analyzy">Analýzy</a>
            <WhenLocked>
              <a href="#cennik">Cenník</a>
            </WhenLocked>
            <a href="#start" className="nav-cta">
              Vybrať model
            </a>
            <AccountLink />
          </nav>
        </div>
      </header>

      <main>
        <section id="top" className="wrap oa-hero">
          <div className="oa-hero-text">
            <p className="eyebrow-plain">Analýzy trhu ojazdených áut</p>
            <h1>Než zavoláš predajcovi, pozri sa na trh.</h1>
            <p className="lede">Férová cena a najlepšie ponuky ojazdených áut z celého slovenského trhu.</p>
            <ModelPicker options={options} />
            <LinkForm items={items} />
          </div>

          <div className="oa-hero-card">
            <article className="verdict" aria-label="Ukážka analýzy">
              <div className="top">
                <span className="label">Ukážka analýzy</span>
                <span className="pill">Zadarmo</span>
              </div>
              <div>
                <p className="car">{sample?.name}</p>
                <p className="facts">
                  {sample?.ads
                    ? `${sample.ads.toLocaleString("sk-SK")} áut z bazoša, autobazar.eu a bazar.sk`
                    : "Inzeráty z bazoša, autobazar.eu a bazar.sk"}
                </p>
              </div>
              <div className="box">
                <span className="k">Medián ceny</span>
                <span className="v">{sample?.median ?? "–"}</span>
              </div>
              {homeSample.picks.length > 0 && (
                <div className="picks">
                  <span className="picks-h">Odporúčané ponuky</span>
                  {homeSample.picks.map((p) => (
                    <a key={p.url} className="pick" href={p.url} target="_blank" rel="noopener" data-analytics-action="sample_pick">
                      <span className="pick-facts">{p.facts}</span>
                      <span className="pick-row">
                        <strong>{p.price}</strong>
                        <span className="pick-fair">férová {p.fair}</span>
                        {p.discount && <span className="pick-disc">{p.discount.replace(/^\+/, "").replace(".", ",")} pod trhom</span>}
                      </span>
                    </a>
                  ))}
                </div>
              )}
              <p className="small">
                <Link href={`/analyza/${homeSample.slug}/`}>Otvoriť celú analýzu {sample?.name} →</Link>
              </p>
            </article>
          </div>
        </section>

        <section id="analyzy" className="wrap">
          <ReportGrid reports={reports} />
        </section>

        <section id="ako" className="wrap oa-section">
          <h2>Ako to funguje</h2>
          <ol className="oa-steps">
            <li>
              <span className="n">1</span>
              <span className="t">Vyber model</span>
              <span className="d">Na výber je {options.length} modelov.</span>
            </li>
            <li>
              <span className="n">2</span>
              <span className="t">Porovnáme celý trh</span>
              <span className="d">Bazoš, autobazar.eu a bazar.sk.</span>
            </li>
            <li>
              <span className="n">3</span>
              <span className="t">Uvidíš, čo sa oplatí</span>
              <span className="d">Férová cena, odporúčané ponuky a rebríček.</span>
            </li>
          </ol>
        </section>

        {/* cenník len keď sú analýzy zamknuté (počas promo allFreeUntil je skrytý) */}
        <WhenLocked>
        <section id="cennik" className="wrap oa-section">
          <h2>Cenník</h2>
          <div className="oa-prices">
            <div className="price-card">
              <span className="name">Zadarmo</span>
              <span className="amount">0 €</span>
              <span className="d">
                {FREE_SLUGS.length} modelov, bez registrácie.
              </span>
              <a className="go" href="#analyzy">
                Pozrieť modely zadarmo
              </a>
            </div>
            <div className="price-card dark">
              <div className="head">
                <span className="name">Všetky modely</span>
              </div>
              <span className="amount">5 €</span>
              <span className="d">
                Všetky analýzy na 30 dní. Jednorazovo, bez predplatného.
              </span>
              <Link className="go" href="/ucet/">
                Odomknúť všetky modely
              </Link>
            </div>
          </div>
        </section>
        </WhenLocked>

        <section aria-label="Čo nevieme" className="wrap oa-honest">
          <div className="in">
            <h2>Hodnotíme inzeráty, nie autá</h2>
            <p>Pred kúpou si daj auto pozrieť v servise a over históriu podľa VIN.</p>
          </div>
        </section>

      </main>

      <FeedbackForm />

      <footer>
        <div className="wrap oa-footer">
          <span>© 2026 OverAuto · overauto.eu</span>
          <nav aria-label="Právne informácie">
            <Link href="/obchodne-podmienky/">Obchodné podmienky</Link>
            <Link href="/ochrana-osobnych-udajov/">Ochrana osobných údajov</Link>
            <a href="#poziadavka">Kontakt</a>
          </nav>
        </div>
        {photos.length > 0 && (
          <details className="wrap oa-credits">
            <summary>Autori fotografií (Wikimedia Commons)</summary>
            {photos.map((p, i) => (
              <span key={p.src}>
                {i > 0 && " · "}
                {p.name} –{" "}
                <a href={p.source} target="_blank" rel="noopener">
                  {p.author}
                </a>{" "}
                ({p.license})
              </span>
            ))}
          </details>
        )}
      </footer>
    </>
  );
}
