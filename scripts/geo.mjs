// Ad location ("Bratislava V - Petržalka", "Nové Mesto n.Váhom", "Šelpice") → [lat, lon] for the map in every analysis.
// sk-places.json: Slovak cities, towns, villages and city parts from OpenStreetMap (© OpenStreetMap contributors, ODbL),
// name (normalized) → [lat, lon]. Regions ("Prešovský kraj"), foreign places and unknown names stay off the map.
import fs from "node:fs";
import path from "node:path";

const PLACES = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "sk-places.json"), "utf8"));

export const placeKey = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bn\.\s*/g, "nad ")
    .replace(/\bp\.\s*/g, "pod ")
    .replace(/\s+/g, " ")
    .trim();

export function geocode(location) {
  const l = placeKey(location);
  if (!l || /\bkraj\b|zahranici|slovensko/.test(l)) return null;
  const [city, part] = l.split(/\s+-\s+/);
  const cands = [part, l, city, city?.replace(/\s+[ivx]+$/, ""), l.split(/[,(]/)[0].trim(), l.split("-")[0].trim()];
  for (const c of cands) if (c && PLACES[c]) return PLACES[c];
  return null;
}
