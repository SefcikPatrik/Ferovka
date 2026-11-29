// Equipment level (výbava) of an ad, from its title and text – used by sync-reports.mjs for the "Výbava" filter.
//
// Every brand names its trims differently, so each trim also gets a comparable level:
//   1 = najnižšia (base), 2 = nižšia, 3 = stredná, 4 = najvyššia (top trim, sport/design lines, L&K …).
// Brands with only three steps use 1 / 3 / 4. Patterns run on normalize()d text (lowercase, no diacritics).
// strict = a common word ("style", "active", "comfort" …): in the ad text it counts only next to "výbava / verzia /
// prevedenie …"; in the title it always counts. The first trim found in the title wins, then the first one in the text.

export const TIERS = { 4: "Najvyššia", 3: "Stredná", 2: "Nižšia", 1: "Najnižšia" };

const t = (name, tier, rx, strict = false) => ({ name, tier, rx: new RegExp(rx, "g"), strict });
const S = true;

const BRANDS = {
  skoda: [
    t("Laurin & Klement", 4, String.raw`\bl ?& ?k\b|laurin|\bl ?\+ ?k\b`),
    t("RS", 4, String.raw`\bv?rs\b(?! ?\d{3}\b)|\brs ?(?:230|245|challenge)\b`, S),
    t("Sportline", 4, String.raw`\bsport ?line\b`),
    t("Scout", 4, String.raw`\bscout(?: ?line)?\b`),
    t("Monte Carlo", 4, String.raw`\bmonte ?carlo\b`),
    t("Elegance", 4, String.raw`\belegance\b`, S),
    t("Selection", 3, String.raw`\bselection\b`, S),
    t("Style", 3, String.raw`\bstyle(?: ?plus|\+)?\b`, S),
    t("Clever", 3, String.raw`\bclever\b`, S),
    t("Ambition", 2, String.raw`\bambition(?: ?plus|\+)?\b`),
    t("Ambiente", 2, String.raw`\bambiente\b`),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
    t("Active", 1, String.raw`\bactive\b`, S),
    t("Classic", 1, String.raw`\bclassic\b`, S),
    t("Essence", 1, String.raw`\bessence\b`, S),
  ],
  vw: [
    t("R-Line", 4, String.raw`\br[- ]?line\b`),
    t("Highline", 4, String.raw`\bhigh ?line\b|\bhigh up\b`),
    t("GTI / GTD / GTE", 4, String.raw`\bgt[ide]\b`),
    t("Elegance", 4, String.raw`\belegance\b`, S),
    t("Carat", 4, String.raw`\bcarat\b`, S),
    t("Exclusive", 4, String.raw`\bexclusive\b`, S),
    t("Aventura / Canyon", 4, String.raw`\baventura\b|\bcanyon\b`),
    t("Sportline", 4, String.raw`\bsport ?line\b`),
    t("GTX", 4, String.raw`\bgtx\b`),
    t("Comfortline", 3, String.raw`\bcomfort ?line\b|\bmove up\b`),
    t("Style", 3, String.raw`\bstyle\b`, S),
    t("United / Join / IQ.Drive", 3, String.raw`\bunited\b|\bjoin\b|\biq\.? ?drive\b`, S),
    t("Business", 3, String.raw`\bbusiness\b`, S),
    t("Trendline", 2, String.raw`\btrend ?line\b`),
    t("Life", 2, String.raw`\blife\b`, S),
    t("Pro", 2, String.raw`\bpro(?: performance)?\b`, S),
    t("Conceptline / Startline", 1, String.raw`\bconcept ?line\b|\bstart ?line\b|\btake up\b`),
    t("Basis", 1, String.raw`\bbasis\b`, S),
    t("Pure", 1, String.raw`\bpure\b`, S),
  ],
  seat: [
    t("Xcellence", 4, String.raw`\bx ?cellence\b`),
    t("FR", 4, String.raw`\bfr\b(?![.-])`, S),
    t("Cupra", 4, String.raw`\bcupra\b`),
    t("Xperience", 4, String.raw`\bx ?perience\b`),
    t("Style", 3, String.raw`\bstyle\b`, S),
    t("Stylance", 3, String.raw`\bstylance\b`),
    t("Copa", 3, String.raw`\bcopa\b`, S),
    t("Reference", 1, String.raw`\breference\b`, S),
    t("Entry", 1, String.raw`\bentry\b`, S),
  ],
  cupra: [t("VZ", 4, String.raw`\bvz ?\d?\b`)],
  audi: [
    t("S line", 4, String.raw`\bs[- ]?line\b`),
    t("Black Edition / Competition", 4, String.raw`\bblack edition\b|\bcompetition\b|\bedition one\b`),
    t("Exclusive", 4, String.raw`\bexclusive\b`, S),
    t("Design / Advanced", 3, String.raw`\bdesign\b|\badvanced\b`, S),
    t("Sport", 3, String.raw`\bsport\b`, S),
    t("Ambition", 3, String.raw`\bambition\b`),
    t("Ambiente", 3, String.raw`\bambiente\b`),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Attraction", 1, String.raw`\battraction\b`),
    t("Basis", 1, String.raw`\bbasis\b`, S),
  ],
  bmw: [
    t("M Sport / M paket", 4, String.raw`\bm[- ]?sport\b|\bm[- ]?pa(?:ket|cket|ckage|k)\b|\bm[- ]?performance\b`),
    t("Luxury Line", 4, String.raw`\bluxury ?line\b`),
    t("Individual", 4, String.raw`\bindividual\b`, S),
    t("Sport Line", 3, String.raw`\bsport ?line\b`),
    t("Modern Line", 3, String.raw`\bmodern ?line\b`),
    t("xLine", 3, String.raw`\bx[- ]?line\b`),
    t("Advantage", 2, String.raw`\badvantage\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
  ],
  mercedes: [
    t("AMG Line", 4, String.raw`\bamg[- ]?(?:line|pa(?:ket|cket|ckage|k)|styling|sport ?pa\w*|exterier|optik)\b`),
    t("Exclusive", 4, String.raw`\bexclusive\b`, S),
    t("Avantgarde", 3, String.raw`\bavant ?garde\b`),
    t("Elegance", 3, String.raw`\belegance\b`, S),
    t("Progressive", 3, String.raw`\bprogressive\b`),
    t("Sport", 3, String.raw`\bsport\b`, S),
    t("Style / Urban", 2, String.raw`\bstyle\b|\burban\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Classic", 1, String.raw`\bclassic\b`, S),
  ],
  opel: [
    t("OPC / GSi", 4, String.raw`\bopc\b|\bgsi\b`),
    t("GS Line", 4, String.raw`\bgs[- ]?line\b`),
    t("Ultimate", 4, String.raw`\bultimate\b`, S),
    t("Innovation", 4, String.raw`\binnovation\b`, S),
    t("Cosmo", 4, String.raw`\bcosmo\b`),
    t("Excellence", 4, String.raw`\bexcellence\b`, S),
    t("Elegance", 3, String.raw`\belegance\b`, S),
    t("Sport", 3, String.raw`\bsport\b`, S),
    t("Design / Dynamic", 3, String.raw`\bdesign ?line\b|\bdynamic\b`, S),
    t("Enjoy", 2, String.raw`\benjoy\b`),
    t("Edition", 2, String.raw`\bedition\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Essentia / Selection", 1, String.raw`\bessentia\b|\bselection\b`, S),
  ],
  ford: [
    t("Vignale", 4, String.raw`\bvignale\b`),
    t("Titanium X", 4, String.raw`\btitanium ?x\b`),
    t("Ghia", 4, String.raw`\bghia\b`),
    t("Wildtrak / Raptor / Limited", 4, String.raw`\bwild ?trak\b|\braptor\b|\blimited\b`, S),
    t("ST-Line", 3, String.raw`\bst[- ]?line\b`),
    t("Titanium", 3, String.raw`\btitanium\b`),
    t("Active", 3, String.raw`\bactive\b`, S),
    t("XLT", 3, String.raw`\bxlt\b`),
    t("Trend", 2, String.raw`\btrend(?: ?plus)?\b`, S),
    t("Cool & Connect / Connected", 2, String.raw`\bcool ?(?:&|and|a) ?connect\b|\bconnected\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Ambiente", 1, String.raw`\bambiente\b`),
    t("XL", 1, String.raw`\bxl\b`, S),
  ],
  hyundai: [
    t("N Line / N", 4, String.raw`\bn[- ]?line\b`),
    t("Premium", 4, String.raw`\bpremium\b`, S),
    t("Luxury / Platinum", 4, String.raw`\bluxury\b|\bplatinum\b`, S),
    t("Executive", 4, String.raw`\bexecutive\b`, S),
    t("Style", 3, String.raw`\bstyle\b`, S),
    t("Smart", 3, String.raw`\bsmart\b`, S),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
    t("Family", 2, String.raw`\bfamily\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Classic / Start", 1, String.raw`\bclassic\b|\bstart\b`, S),
  ],
  kia: [
    t("GT-Line", 4, String.raw`\bgt[- ]?line\b`),
    t("Platinum", 4, String.raw`\bplatinum\b`, S),
    t("Exclusive", 4, String.raw`\bexclusive\b`, S),
    t("Gold", 3, String.raw`\bgold\b`, S),
    t("EX", 3, String.raw`\bex\b(?![.-])`, S),
    t("Style", 3, String.raw`\bstyle\b`, S),
    t("Silver", 2, String.raw`\bsilver\b`, S),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
    t("Spin / LX", 1, String.raw`\bspin\b|\blx\b`, S),
  ],
  toyota: [
    t("GR Sport", 4, String.raw`\bgr[- ]?sport\b`),
    t("Executive", 4, String.raw`\bexecutive\b`, S),
    t("Prestige / Lounge", 4, String.raw`\bprestige\b|\blounge\b`, S),
    t("Selection", 3, String.raw`\bselection\b`, S),
    t("Style", 3, String.raw`\bstyle\b`, S),
    t("Sol", 3, String.raw`\bsol\b`, S),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
    t("Luna", 2, String.raw`\bluna\b`, S),
    t("Active", 1, String.raw`\bactive\b`, S),
    t("Terra / Live", 1, String.raw`\bterra\b|\blive\b`, S),
  ],
  lexus: [
    t("F Sport", 4, String.raw`\bf[- ]?sport\b`),
    t("Luxury", 4, String.raw`\bluxury\b`, S),
    t("Executive / Premium", 3, String.raw`\bexecutive\b|\bpremium\b`, S),
    t("Elegance", 3, String.raw`\belegance\b`, S),
    t("Comfort / Business", 2, String.raw`\bcomfort\b|\bbusiness\b`, S),
  ],
  honda: [
    t("Type R", 4, String.raw`\btype[- ]?r\b`),
    t("Executive / Prestige", 4, String.raw`\bexecutive\b|\bprestige\b`, S),
    t("Lifestyle", 3, String.raw`\blifestyle\b`, S),
    t("Elegance", 3, String.raw`\belegance\b`, S),
    t("Sport", 3, String.raw`\bsport\b`, S),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
  ],
  mazda: [
    t("Takumi / Homura", 4, String.raw`\btakumi\b|\bhomura\b`),
    t("Revolution", 4, String.raw`\brevolution(?: ?top)?\b`, S),
    t("Signature", 4, String.raw`\bsignature\b`, S),
    t("Exclusive-Line", 3, String.raw`\bexclusive[- ]?line\b`),
    t("Attraction", 3, String.raw`\battraction\b`, S),
    t("Center-Line", 2, String.raw`\bcenter[- ]?line\b`),
    t("Challenge", 2, String.raw`\bchallenge\b`, S),
    t("Prime-Line", 1, String.raw`\bprime[- ]?line\b`),
    t("Emotion", 1, String.raw`\bemotion\b`, S),
  ],
  nissan: [
    t("Tekna", 4, String.raw`\btekna\+?\b`),
    t("N-Connecta", 3, String.raw`\bn[- ]?connecta\b`),
    t("N-Tec / N-Design", 3, String.raw`\bn[- ]?tec\b|\bn[- ]?design\b`),
    t("Acenta", 2, String.raw`\bacenta\b`),
    t("Visia", 1, String.raw`\bvisia\b`),
  ],
  peugeot: [
    t("GT", 4, String.raw`\bgt(?:[- ]?line)?\b`, S),
    t("Féline", 4, String.raw`\bfeline\b`),
    t("Allure", 3, String.raw`\ballure\b`),
    t("Premium", 3, String.raw`\bpremium\b`, S),
    t("Active", 2, String.raw`\bactive\b`, S),
    t("Style / Business", 2, String.raw`\bstyle\b|\bbusiness\b`, S),
    t("Access / Like", 1, String.raw`\baccess\b|\blike\b`, S),
  ],
  citroen: [
    t("Exclusive", 4, String.raw`\bexclusive\b`, S),
    t("Shine Pack / Max", 4, String.raw`\bshine ?pack\b|\bmax\b`, S),
    t("Shine", 3, String.raw`\bshine\b`, S),
    t("Collection", 3, String.raw`\bcollection\b`, S),
    t("Feel", 2, String.raw`\bfeel\b`, S),
    t("Seduction / Tendance", 2, String.raw`\bseduction\b|\btendance\b`, S),
    t("Business", 2, String.raw`\bbusiness\b`, S),
    t("Live / Attraction", 1, String.raw`\blive\b|\battraction\b`, S),
  ],
  renault: [
    t("Initiale Paris", 4, String.raw`\binitiale\b`),
    t("R.S. Line / GT Line", 4, String.raw`\br\.? ?s\.? ?line\b|\bgt[- ]?line\b`),
    t("Esprit Alpine / Iconic", 4, String.raw`\besprit alpine\b|\biconic\b`, S),
    t("Privilege / Bose", 4, String.raw`\bprivilege\b|\bbose\b`, S),
    t("Intens", 3, String.raw`\bintens\b`),
    t("Techno", 3, String.raw`\btechno\b`, S),
    t("Dynamique", 3, String.raw`\bdynamique\b`, S),
    t("Zen", 2, String.raw`\bzen\b`, S),
    t("Expression / Evolution", 2, String.raw`\bexpression\b|\bevolution\b|\bequilibre\b`, S),
    t("Limited", 2, String.raw`\blimited\b`, S),
    t("Life / Authentique", 1, String.raw`\blife\b|\bauthentique\b|\baccess\b`, S),
  ],
  dacia: [
    t("Prestige / Journey / Extreme", 4, String.raw`\bprestige\b|\bjourney\b|\bextreme\b|\btechroad\b`, S),
    t("Laureate", 3, String.raw`\blaureate\b`),
    t("Comfort / Expression", 3, String.raw`\bcomfort\b|\bexpression\b`, S),
    t("Ambiance / Essential", 2, String.raw`\bambiance\b|\bessential\b|\barctica\b`, S),
    t("Access", 1, String.raw`\baccess\b`, S),
  ],
  fiat: [
    t("Dolcevita / Emotion", 4, String.raw`\bdolce ?vita\b|\bemotion\b`, S),
    t("Lounge", 3, String.raw`\blounge\b`, S),
    t("Sport / Cross", 3, String.raw`\bsport\b|\bcross\b`, S),
    t("Easy / Dynamic", 2, String.raw`\beasy\b|\bdynamic\b`, S),
    t("Pop / Active", 1, String.raw`\bpop\b|\bactive\b`, S),
  ],
  "alfa-romeo": [
    t("Quadrifoglio / Veloce", 4, String.raw`\bquadrifoglio\b|\bveloce\b`),
    t("Ti", 4, String.raw`\bti\b`, S),
    t("Exclusive / Sprint", 3, String.raw`\bexclusive\b|\bsprint\b|\bdistinctive\b`, S),
    t("Super", 2, String.raw`\bsuper\b`, S),
    t("Progression / Business", 1, String.raw`\bprogression\b|\bbusiness\b`, S),
  ],
  volvo: [
    t("R-Design", 4, String.raw`\br[- ]?design\b`),
    t("Inscription", 4, String.raw`\binscription\b`),
    t("Summum / Ultimate", 4, String.raw`\bsummum\b|\bultimate\b`, S),
    t("Plus", 3, String.raw`\bplus\b`, S),
    t("Momentum", 2, String.raw`\bmomentum\b`),
    t("Core", 2, String.raw`\bcore\b`, S),
    t("Kinetic / Base", 1, String.raw`\bkinetic\b|\bbase\b`, S),
  ],
  jeep: [
    t("Trailhawk / Overland / Summit", 4, String.raw`\btrailhawk\b|\boverland\b|\bsummit\b|\brubicon\b|\bsahara\b`),
    t("Limited", 4, String.raw`\blimited\b`, S),
    t("Night Eagle / S", 3, String.raw`\bnight eagle\b|\bupland\b`, S),
    t("Longitude", 2, String.raw`\blongitude\b`),
    t("Sport", 1, String.raw`\bsport\b`, S),
  ],
  "land-rover": [
    t("Autobiography / Vogue", 4, String.raw`\bautobiography\b|\bvogue\b`),
    t("HSE", 4, String.raw`\bhse\b`),
    t("R-Dynamic / Dynamic", 4, String.raw`\br[- ]?dynamic\b|\bdynamic\b`, S),
    t("SE", 3, String.raw`\bse\b`, S),
    t("Pure", 1, String.raw`\bpure\b`, S),
  ],
  jaguar: [
    t("R-Sport / R-Dynamic", 4, String.raw`\br[- ]?sport\b|\br[- ]?dynamic\b`),
    t("Portfolio", 4, String.raw`\bportfolio\b`),
    t("Prestige", 3, String.raw`\bprestige\b`, S),
    t("Pure", 1, String.raw`\bpure\b`, S),
  ],
  mini: [
    t("John Cooper Works", 4, String.raw`\bjcw\b|\bjohn cooper works\b`),
    t("Yours", 4, String.raw`\byours\b`, S),
    t("Chili", 3, String.raw`\bchili\b`, S),
    t("Pepper", 2, String.raw`\bpepper\b`, S),
    t("Salt", 1, String.raw`\bsalt\b`, S),
  ],
  mitsubishi: [
    t("Instyle", 4, String.raw`\binstyle\b`),
    t("Intense", 3, String.raw`\bintense\b`, S),
    t("Invite", 2, String.raw`\binvite\b`, S),
    t("Inform", 1, String.raw`\binform\b`, S),
  ],
  mg: [
    t("Luxury / Exclusive", 4, String.raw`\bluxury\b|\bexclusive\b|\btrophy\b`, S),
    t("Comfort / Excite", 2, String.raw`\bcomfort\b|\bexcite\b`, S),
    t("Standard", 1, String.raw`\bstandard\b|\bexplore\b`, S),
  ],
  smart: [
    t("Brabus", 4, String.raw`\bbrabus\b`),
    t("Prime", 4, String.raw`\bprime\b`, S),
    t("Passion / Pulse", 3, String.raw`\bpassion\b|\bpulse\b`, S),
    t("Pure", 1, String.raw`\bpure\b`, S),
  ],
  ssangyong: [
    t("Sapphire", 4, String.raw`\bsapphire\b`),
    t("Quartz", 3, String.raw`\bquartz\b`),
    t("Clever", 2, String.raw`\bclever\b`, S),
    t("Crystal", 1, String.raw`\bcrystal\b`, S),
  ],
  subaru: [
    t("Executive / Exclusive", 4, String.raw`\bexecutive\b|\bexclusive\b|\bplatinum\b`, S),
    t("Style / Premium", 3, String.raw`\bstyle\b|\bpremium\b`, S),
    t("Comfort", 2, String.raw`\bcomfort\b`, S),
    t("Active / Pure", 1, String.raw`\bactive\b|\bpure\b`, S),
  ],
  suzuki: [
    t("Elegance", 4, String.raw`\belegance\+?\b|\bjlx\b`, S),
    t("Premium / Style", 3, String.raw`\bpremium\b|\bstyle\b|\bglx\b`, S),
    t("Comfort / Club", 2, String.raw`\bcomfort\b|\bclub\b|\bjx\b`, S),
    t("GL / Basic", 1, String.raw`\bgl\b|\bbasic\b`, S),
  ],
  tesla: [
    t("Performance", 4, String.raw`\bperformance\b`),
    t("Long Range", 3, String.raw`\blong ?range\b|\blr\b`),
    t("Standard Range", 1, String.raw`\bstandard ?range\b|\bsr\+|\brwd\b`),
  ],
  chevrolet: [
    t("LTZ", 4, String.raw`\bltz\b`),
    t("LT", 3, String.raw`\blt\b`, S),
    t("LS", 1, String.raw`\bls\b`, S),
  ],
  porsche: [],
};

// models whose ladder differs from the brand's
const MODELS = {
  "vw-up": [t("high up!", 4, String.raw`\bhigh ?up\b`), t("move up!", 3, String.raw`\bmove ?up\b`), t("take up!", 1, String.raw`\btake ?up\b`)],
  "skoda-citigo": [t("Elegance", 4, String.raw`\belegance\b`, S), t("Style", 3, String.raw`\bstyle\b`, S), t("Ambition", 2, String.raw`\bambition\b`), t("Active", 1, String.raw`\bactive\b`, S)],
};

export const brandOf = (slug) => Object.keys(BRANDS).find((b) => slug === b || slug.startsWith(`${b}-`)) ?? null;

export const normalize = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/’/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ");

// "výbava Style", "vo výbave Style", "v prevedení Ambition", "Style výbava", "výbavový stupeň: Style"
const BEFORE = /(?:vybav\w*|verzi\w*|prevedeni\w*|stupe\w*|edici\w*|trim|level|paket\w*)\W{0,4}(?:\w+\W{1,3}){0,2}$/;
const AFTER = /^\W{0,4}(?:vybav\w*|verzi\w*|prevedeni\w*|pake\w*)/;

function first(rules, s, inText) {
  let best = null;
  for (const r of rules) {
    r.rx.lastIndex = 0;
    let m;
    while ((m = r.rx.exec(s))) {
      if (best && m.index >= best.at) break;
      if (inText && r.strict && !BEFORE.test(s.slice(Math.max(0, m.index - 40), m.index)) && !AFTER.test(s.slice(m.index + m[0].length, m.index + m[0].length + 20)))
        continue;
      best = { name: r.name, tier: r.tier, at: m.index };
      break;
    }
  }
  return best;
}

/** { trim, tier } or null for an ad of the analysis `slug`. */
export function detectTrim(slug, title, text = "") {
  const brand = brandOf(slug);
  const rules = [...(MODELS[slug] ?? []), ...(brand ? BRANDS[brand] : [])];
  if (!rules.length) return null;
  // body names are not trims: "Sport Tourer", "Sportback", "Sportswagen", "Sportsvan"
  const clean = (s) => normalize(s).replace(/\bsports? ?(tourer|wagon|wagen|back|van)\b/g, "$1");
  const hit = first(rules, clean(title), false) ?? first(rules, clean(text).slice(0, 4000), true);
  return hit ? { trim: hit.name, tier: hit.tier } : null;
}
