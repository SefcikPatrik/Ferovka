import type { Metadata } from "next";
import SimpleHeader, { SimpleFooter } from "@/components/SimpleHeader";
import { allPhotos } from "@/lib/reports";

export const metadata: Metadata = { title: "Autori fotografií", robots: { index: false } };

/** Attribution required by the photo licences (its own page, so the home page stays small on phones). */
export default function PhotoCredits() {
  return (
    <>
      <SimpleHeader />
      <main className="legal">
        <h1>Autori fotografií</h1>
        <p>Fotografie áut sú z Wikimedia Commons.</p>
        <ul>
          {allPhotos().map((p) => (
            <li key={p.src}>
              {p.name} –{" "}
              <a href={p.source} target="_blank" rel="noopener">
                {p.author}
              </a>{" "}
              ({p.license})
            </li>
          ))}
        </ul>
      </main>
      <SimpleFooter />
    </>
  );
}
