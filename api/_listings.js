// Shared by scripts/build-listings.mjs (writes the index) and api/inzerat.js (looks an ad up in it).
// The index holds every rated ad of every analysis, split into SHARDS files by its id, so one lookup reads ~1/64 of it.

export const SHARDS = 64;

/** Our id of an ad from its address: bazoš "197120840", autobazar.eu "ab-AedqIOkTjTP", bazar.sk "bs-38928652". */
export function adKey(url) {
  let u;
  try {
    u = new URL(String(url ?? "").trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const p = u.pathname;
  if (host.endsWith("bazos.sk")) return p.match(/\/inzerat\/(\d{6,})/)?.[1] ?? null;
  if (host.endsWith("autobazar.eu")) {
    const m = p.match(/\/detail\/[^/]+\/([A-Za-z0-9_-]{6,})\/?$/) ?? p.match(/\/detail\/([A-Za-z0-9_-]{6,})\/?$/);
    return m ? `ab-${m[1]}` : null;
  }
  if (host.endsWith("bazar.sk")) {
    const m = p.match(/^\/(\d{6,})-/);
    return m ? `bs-${m[1]}` : null;
  }
  return null;
}

export function shardOf(key) {
  let h = 0;
  for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return String(h % SHARDS).padStart(2, "0");
}
