"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isFree } from "@/lib/access";
import { hasAccess, useAllFree, useUser } from "@/lib/account";
import { reports } from "@/lib/reports";

// from the catalogue in the JS bundle, not a prop: props are written into the HTML once more
const options = reports
  .filter((r) => r.kind !== "comparison")
  .map((r) => ({ slug: r.slug, name: r.name, free: isFree(r.slug) }))
  .sort((a, b) => a.name.localeCompare(b.name, "sk"));

/** Hero form (in the place of the design's link field): pick a model → its market analysis. */
export default function ModelPicker() {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const unlocked = hasAccess(useUser());
  const promo = useAllFree();
  const free = options.filter((o) => o.free);
  // without paid access only the free models are offered
  const rest = unlocked ? options.filter((o) => !o.free) : [];
  const lockedCount = options.length - free.length;
  return (
    <form
      id="start"
      className="oa-start"
      onSubmit={(e) => {
        e.preventDefault();
        if (slug) router.push(`/analyza/${slug}/`);
      }}
    >
      <label htmlFor="model">Model auta</label>
      <div className="row">
        <select id="model" value={slug} onChange={(e) => setSlug(e.target.value)} required>
          <option value="">Vyber model…</option>
          <optgroup label="Zadarmo">
            {free.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </optgroup>
          {unlocked ? (
            <optgroup label={promo ? "Ďalšie modely (teraz tiež zadarmo)" : "Prémiové (máš odomknuté)"}>
              {rest.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          ) : (
            <option disabled>+ ďalších {lockedCount} modelov po zaplatení 5 €</option>
          )}
        </select>
        <button type="submit" data-analytics-action="model_pick">
          Zobraziť analýzu
        </button>
      </div>
    </form>
  );
}
