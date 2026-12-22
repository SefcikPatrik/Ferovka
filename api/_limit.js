// Rate limit shared by the account and feedback functions. Every attempt is an empty marker limit/<kind>/<hash>/<time>
// in the private Blob store. Only a keyed hash of the IP address / e-mail is kept and Vercel deletes it after a day.
import crypto from "node:crypto";
import * as blob from "@vercel/blob";

export const MINUTE = 60e3;
export const HOUR = 60 * MINUTE;
export const TOO_MANY = "Priveľa pokusov. Skús to prosím neskôr.";

// Vercel sets x-forwarded-for itself, a visitor cannot forge it
export const ipOf = (req) => String(req.headers["x-forwarded-for"] ?? req.headers["x-real-ip"] ?? "").split(",")[0].trim() || "?";

/** true = one of the rules [kind, key, max, windowMs] is already used up; otherwise the attempt is recorded for all. */
export async function limited(rules, store = blob, now = Date.now()) {
  try {
    const checked = await Promise.all(rules.map(async ([kind, key, max, windowMs]) => {
      const hash = crypto.createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`limit|${kind}|${key}`).digest("hex").slice(0, 32);
      const prefix = `limit/${kind}/${hash}/`;
      let used = 0, cursor;
      do {
        const page = await store.list({ prefix, limit: 1000, cursor });
        used += page.blobs.filter((b) => now - Number(b.pathname.slice(prefix.length).split("-")[0]) < windowMs).length;
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor && used < max);
      return { prefix, over: used >= max };
    }));
    if (checked.some((c) => c.over)) return true;
    await Promise.all(checked.map(({ prefix }) =>
      store.put(`${prefix}${now}-${crypto.randomBytes(4).toString("hex")}`, "1", { access: "private", contentType: "text/plain", addRandomSuffix: false, ttlDays: 1 })));
  } catch (e) {
    console.error("rate limit failed", e?.message); // a storage hiccup must not lock everybody out
  }
  return false;
}
