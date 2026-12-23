// Rules that decide whether a job is worth showing, and how well it matches the resume.
//
// Two scores, each out of 100:
//   resume — how well your resume covers the job's skills (required ones count most)
//   fit    — whether the job fits what you are looking for (level, location, AI focus, graduation window)
// total = 60% resume + 40% fit, used for sorting.

import { CORE, SKILLS, PROFILE, findSkills } from "./skills.ts";
import type { Job } from "./sources.ts";
import { L } from "./i18n.ts";
import { existsSync, readFileSync } from "node:fs";

// Common English words (lowercase entries of the system dictionary), used to keep keyword gaps technical.
let DICT: Set<string> | null = null;
function common(w: string): boolean {
  if (!DICT) {
    const f = "/usr/share/dict/words";
    DICT = new Set(existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(x => x && x === x.toLowerCase()) : []);
  }
  const base = w.replace(/(ies|es|s|ed|ing)$/, "");
  return DICT.has(w) || DICT.has(base) || DICT.has(base + "e") || DICT.has(w.replace(/s$/, ""));
}

export type Config = {
  profile?: string;
  graduation?: string; // "YYYY-MM"; leave out if graduation windows don't matter to you
  maxYears: number;
  // cities: plain text found in the location. states: US states as "CA" or "California".
  locations: { remoteUS: boolean; cities: string[]; states?: string[]; label?: string };
  excludeTitle: string[];
  excludeText: string[];
  includeTitle: string[];
  includeTitleRe?: string[]; // regular expressions, for words that need word boundaries (e.g. "\\bit\\b")
  excludeTitleRe?: string[];
  requireLevel?: boolean; // true: drop postings that state no level or years (default true)
  maxTitleLevel?: number; // highest title level kept: 1 drops "II" and up, 2 drops "III" and up (default 1)
  minScore: number;
  maxAgeDays?: number;
  level?: "entry" | "mid" | "senior"; // see levels.ts; entry is the default
  minYears?: number; // mid/senior: postings asking fewer years than this score lower // drop postings first posted more than this many days ago (postings with no date are kept)
};

// Plain-text rules match from the start of a word, so "itar" doesn't hit "military". The rest of the word is free
// ("recruit" hits "recruiter"); a trailing space means the word ends there ("swe " hits "SWE", not "Swedish").
const wordRes = new Map<string, RegExp>();
export function hasWord(text: string, w: string): boolean {
  let re = wordRes.get(w);
  if (!re) {
    const body = w.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    re = new RegExp(`(?<![a-z0-9])${body}${/\s$/.test(w) ? "(?![a-z0-9])" : ""}`, "i");
    wordRes.set(w, re);
  }
  return re.test(text);
}

const anyRe = (list: string[] | undefined, s: string) => (list ?? []).some(p => new RegExp(p, "i").test(s));

// Whether a title passes the include/exclude title rules (used before fetching details from searched boards too).
export function titleAllowed(title: string, cfg: Config): string | undefined {
  const t = title.toLowerCase();
  const hasInclude = (cfg.includeTitle?.length ?? 0) + (cfg.includeTitleRe?.length ?? 0) > 0;
  if (hasInclude && !(cfg.includeTitle ?? []).some(w => hasWord(t, w)) && !anyRe(cfg.includeTitleRe, t)) return "not an engineering title";
  const bad = (cfg.excludeTitle ?? []).find(w => hasWord(t, w)) ?? (cfg.excludeTitleRe ?? []).find(p => new RegExp(p, "i").test(t));
  if (bad) return `title has "${bad.trim()}"`;
  return undefined;
}

// Titles above the allowed level ("Engineer II", "L4", "Tier 3"...).
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"];
function aboveLevel(n: number): RegExp {
  if (n <= 1) return NOT_ENTRY_TITLE;
  if (n >= ROMAN.length) return /(?!)/; // no title-level limit
  const r = ROMAN.slice(n).join("|"), d = `[${n + 1}-9]`;
  return new RegExp(`\\b(${r}|${d})\\b(?!\\d)|\\bl${d}\\b|\\be${d}\\b`, "i");
}

export type Resume = { text: string; skills: Set<string> };

export type Result = {
  job: Job;
  score: number;
  resumeScore: number;
  fitScore: number;
  label: "Strong" | "Good" | "Stretch";
  where: string;
  years: number | null;
  required: string[]; // skills found in the requirements part of the posting
  nice: string[]; // skills found in nice-to-have or elsewhere
  matched: string[];
  missingRequired: string[];
  missingNice: string[];
  keywords: string[]; // frequent posting terms that never appear in the resume
  flags: string[];
  dropped?: string;
  tracked?: { status: string; applied: string }; // from the online tracker export
};

// Every country name except the ones that are also US places (Georgia, Jersey, Lebanon...), plus regions and big cities.
const US_PLACES = new Set(["US", "UM", "PR", "GU", "VI", "AS", "MP", "WS", "GE", "JE", "LB", "MX"]);
const COUNTRIES = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const out: string[] = [];
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b), name = US_PLACES.has(code) ? undefined : names.of(code);
    if (name && /^[\p{L} ’'-]+$/u.test(name)) out.push(name);
  }
  return out.join("|");
})();
export const NON_US = new RegExp(String.raw`(?<![\p{L}])(?:${COUNTRIES})(?![\p{L}])|\beu\b|europe|uk&i|canada|toronto|vancouver|montreal|london|\buk\b|united kingdom|ireland|dublin|germany|berlin|munich|france|paris|india|bangalore|bengaluru|hyderabad|singapore|japan|tokyo|australia|sydney|brazil|(?<!new )mexico|poland|warsaw|netherlands|amsterdam|spain|madrid|israel|tel aviv|emea|apac|latam|korea|seoul|philippines|argentina|colombia|costa rica|chile|peru|dubai|abu dhabi|\buae\b|united arab emirates|riyadh|saudi|qatar|\bmena\b|middle east|turkey|istanbul|egypt|cairo|nigeria|lagos|kenya|nairobi|south africa|sweden|stockholm|norway|oslo|denmark|copenhagen|finland|helsinki|switzerland|zurich|austria|vienna|belgium|brussels|portugal|lisbon|italy|milan|romania|bucharest|czech|prague|hungary|budapest|greece|serbia|belgrade|ukraine|estonia|lithuania|china|beijing|shanghai|shenzhen|hong kong|taiwan|taipei|vietnam|thailand|bangkok|indonesia|jakarta|malaysia|kuala lumpur|new zealand|auckland|melbourne|pakistan|bangladesh|sri lanka|mumbai|delhi|pune|chennai|gurgaon|gurugram|noida|\bmx\b|guadalajara|\bqc\b|montréal|quebec|calgary|alberta|ottawa|british columbia|são paulo|sao paulo|bogotá|bogota|buenos aires|paraguay|lebanon|beirut|baku|remote, (?:kr|jp|ph|de|fr|gb|pl|es|pt|br)\b`, "iu");
export const US = /\bus\b|\busa\b|u\.s\.|united states|north america|americas|anywhere/i;

const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

// True when the location names one of these US states ("Irvine, CA", "California", "US-CA-Irvine").
// Abbreviations only count in capitals, so "ca" inside "Canada" or "Chicago" doesn't match.
export function inStates(location: string, states: string[] = []): boolean {
  if (!states.length) return false;
  const res = states.flatMap(s => {
    const t = s.trim();
    const abbr = STATES[t.toUpperCase()] ? t.toUpperCase() : Object.keys(STATES).find(k => STATES[k].toLowerCase() === t.toLowerCase());
    if (!abbr) return [];
    const name = STATES[abbr].toLowerCase().replace(/ /g, "\\s+");
    return [
      new RegExp(`(?<![A-Za-z])${abbr}(?![A-Za-z])`),
      // "Virginia" not inside "West Virginia"; "Washington" not when it means Washington, DC.
      new RegExp(`(?<!west\\s)\\b${name}\\b(?!,?\\s*d\\.?\\s?c\\b)`, "i"),
    ];
  });
  return location.split(/;|\|/).some(part => (!NON_US.test(part) || US.test(part)) && res.some(re => re.test(part)));
}

export function whereFits(job: Job, cfg: Config): string {
  const loc = job.location.toLowerCase();
  if (cfg.locations.cities.some(c => loc.includes(c)) || inStates(job.location, cfg.locations.states)) return cfg.locations.label || "Local";
  if (cfg.locations.remoteUS && job.remote) {
    const parts = job.location.split(/;|\|/).map(p => p.trim()).filter(Boolean);
    // "Toronto; Remote (US)": the parts that say where remote is decide. A bare "Remote" says nothing, so use the others.
    const remoteParts = parts.filter(p => /remote/i.test(p) && p.replace(/remote|[^a-z]/gi, ""));
    const others = parts.filter(p => p.replace(/remote|[^a-z]/gi, ""));
    const decide = remoteParts.length ? remoteParts : others;
    const usPart = decide.some(p => !NON_US.test(p) || US.test(p));
    if (!decide.length || usPart) return "Remote US";
  }
  return "";
}

// Smallest "N+ years ... experience" number in the text, or null.
export function minYears(text: string): number | null {
  const re = /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*years?(?:'|’)?\s*(?:of\s+)?[^.\n]{0,70}?experience/gi;
  let min: number | null = null;
  for (const m of text.matchAll(re)) {
    const n = parseInt(m[1], 10);
    if (n <= 15 && (min === null || n < min)) min = n;
  }
  return min;
}

const ENTRY_TITLE = /new grad|graduate|university|junior|\bjr\.?\b|associate|early.career|entry|apprentice|engineer,? i\b|engineer i\s*[,(-]|\bi\s*$|\blevel 1\b|\bl1\b|\be1\b/i;
const ENTRY_TEXT = /new grad|recent (college )?graduates?|entry.level|early.career|0\s*(?:-|–|to)\s*[12]\s*years|internship experience counts|internships? count/i;
const NOT_ENTRY_TITLE = /\b(ii|iii|iv|2|3|4)\b(?!\d)|\bl[3-9]\b|\be[3-9]\b/i;

// ---- Splitting a posting into required / nice-to-have / other parts ----

type Part = "required" | "nice" | "other";
const H_NICE = /nice.to.have|bonus|preferred|pluses|extra credit|great if|would be (great|nice|a plus)|not required|stand out|it'?s a plus|even better/i;
const H_REQ = /requirement|qualification|what you('ll)? (need|bring)|you (have|bring|might be)|must.have|about you|looking for|who you are|minimum|what we('re)? look|you should have|skills/i;
const H_OTHER = /benefit|perks|about (us|the)|what you('ll)? (do|work)|responsibilit|the role|role overview|compensation|salary|pay range|equal opportunity|why (join|work)|culture|how we|interview|day.to.day|in this role|our team|the team|location|who we are|mission/i;
const LINE_NICE = /\b(a plus|is a plus|are a plus|bonus|nice to have|preferred|ideally|helpful)\b/i;

export function splitParts(text: string): { lines: { text: string; part: Part }[]; found: boolean } {
  let part: Part = "other";
  let found = false;
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean).map(line => {
    const short = line.length <= 80 && line.split(/\s+/).length <= 10 && !/[.!?]$/.test(line);
    if (short || line.endsWith(":")) {
      if (H_NICE.test(line)) { part = "nice"; found = true; return { text: line, part }; }
      if (H_REQ.test(line)) { part = "required"; found = true; return { text: line, part }; }
      if (H_OTHER.test(line)) { part = "other"; return { text: line, part }; }
    }
    return { text: line, part: part === "required" && LINE_NICE.test(line) ? "nice" as Part : part };
  });
  return { lines, found };
}

// ---- Posting terms the resume never mentions ----

const STOP = new Set(`a about above across after again all also an and any are as at be because been before being between both but by can could did do does doing during each either etc every few for from further had has have having help how i if in including into is it its itself just like make may more most must my new no not now of on once one only or other our out over own per plus same should so some such than that the their them then there these they this those through to too under until up us use used using very via want was we well were what when where which while who whom why will with within without would you your yours yourself
able ability across work working team teams experience experiences role build building strong great good best skills skill year years knowledge understanding including environment environments company product products customer customers job candidate candidates opportunity opportunities based level range salary pay equity benefits time across people world help helping new day days part full plus within role's high quality ensure across deliver delivering support supporting own owning end ideal looking join based apply application applicants equal employer status law laws basis gender race religion disability veteran national origin sexual orientation identity age please information applicable including location locations office offices hybrid remote compensation bonus total package range ranges factors factor including market across us usa united states california new york francisco san city need needs bring brings behind interest interested useful intuitive specialized full-time part-time headquarters following disciplines discipline graduation date familiarity familiar competencies competency creative passion passionate excited exciting fast fast-paced pace paced self-starter detail detail-oriented oriented curious curiosity collaborative collaborate collaboration communication communicate clear clearly written verbal problem problems solving solve solver mindset growth learn learning eager motivated thrive thrives ambiguity ownership impact impactful meaningful hands-on hands proven track record demonstrated solid deep excellent exceptional comfortable responsible responsibilities required requirements preferred qualifications minimum degree bachelor bachelor's computer science field related equivalent practical professional industry real-world modern scalable reliable maintainable robust high-quality highly various multiple different similar relevant other others ideally especially particularly someone person individual engineers engineer engineering software developer developers development code coding codebase technical technology technologies tools tool feature features projects project internship internships intern college university students student grads grad graduate graduates recent santa monica angeles los`.split(/\s+/));

export function keywordGaps(text: string, resumeText: string, company = "", limit = 8): string[] {
  const resume = resumeText.toLowerCase();
  const companyWords = new Set(company.toLowerCase().split(/\W+/).filter(Boolean));
  // words written with a capital letter mid-sentence (Figma, Hono, HIPAA) or with tech symbols (ci/cd, k8s)
  const proper = new Set<string>();
  for (const m of text.matchAll(/(?<=[a-z0-9,] )([A-Z][A-Za-z0-9+#.]*[A-Za-z0-9+#]|[A-Z]{2,})\b/g)) proper.add(m[1].toLowerCase());
  const techy = (w: string) => w.length > 2 && !common(w) && (proper.has(w) || (/[0-9+#/]/.test(w) && /[a-z]/.test(w) && w !== "and/or"));
  const counts = new Map<string, number>();
  const add = (t: string) => counts.set(t, (counts.get(t) ?? 0) + 1);
  for (const sentence of text.toLowerCase().split(/[.\n;:!?()•·]/)) {
    const words = sentence.split(/[^a-z0-9+#.\-/]+/).map(w => w.replace(/^[.\-/]+|[.\-/]+$/g, "")).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.length > 1 && !STOP.has(w) && !companyWords.has(w) && techy(w)) add(w);
      const n = words[i + 1];
      if (n && !STOP.has(w) && !STOP.has(n) && !companyWords.has(w) && !companyWords.has(n) && w.length > 2 && n.length > 2 && !/^\d/.test(w) && !/^\d/.test(n)) add(`${w} ${n}`);
    }
  }
  const knownSkill = (t: string) => SKILLS.some(k => k.re.test(t));
  const out = [...counts.entries()]
    .filter(([t, c]) => (c >= 2 || (!t.includes(" ") && proper.has(t))) && !resume.includes(t) && !knownSkill(t))
    .map(([t, c]) => [t, c * (t.includes(" ") ? 2 : 1)] as const) // two-word phrases say more
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
  // drop single words already inside a chosen phrase
  const picked: string[] = [];
  for (const t of out) {
    if (picked.length >= limit) break;
    if (picked.some(p => p.includes(t) || t.includes(p))) continue;
    picked.push(t);
  }
  return picked;
}

// ---- Scoring ----

// Duties that only senior engineers are given. Used when a posting states no years and no entry-level wording.
export const SENIOR_TEXT = /\b(technical leadership|tech lead\b|lead(ing)? (the )?(technical )?(design|architecture|strategy|roadmap)|set(ting)? (the )?(technical|engineering) (direction|vision|strategy)|raise the (quality )?bar|mentor(ing|s)? (and \w+ )?(other |junior |more junior )?(engineers|developers|teammates|team members)|seasoned|extensive experience|deep expertise|proven track record|expert[- ]level|significant experience)\b/i;

// Lowest USD amount in a pay string like "$196,000-$294,000" or "$150K–$270K"; 0 when there is none or it isn't USD.
export function payFloor(pay: string | undefined): number {
  if (!pay || /CA\$|C\$|£|€/.test(pay)) return 0;
  const n = [...pay.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*([kK])?/g)].map(m => parseFloat(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1)).filter(x => x >= 20000);
  return n.length ? Math.min(...n) : 0;
}

export function score(job: Job, resume: Resume, cfg: Config, opts: { keepAll?: boolean; loose?: boolean } = {}): Result {
  const title = job.title.toLowerCase();
  const text = job.text;
  const low = (job.title + "\n" + text).toLowerCase();
  const flags: string[] = [];
  let dropped: string | undefined;

  dropped = titleAllowed(job.title, cfg);
  const maxLevel = cfg.maxTitleLevel ?? 1;
  if (!dropped && aboveLevel(maxLevel).test(job.title) && !/2026|2027|2025/.test(job.title)) dropped = maxLevel <= 1 ? "title is level II or above" : `title is above level ${maxLevel}`;
  // Equal-opportunity boilerplate defines "veteran" by the Department of Defense; that says nothing about the job.
  const own = low.split(/\n|(?<=[.!?])\s+/).filter(x => !/veteran|campaign badge/.test(x)).join("\n");
  const badText = cfg.excludeText.find(w => hasWord(own, w));
  if (!dropped && badText) dropped = `mentions "${badText.trim()}"`;

  let where = whereFits(job, cfg);
  if (where === "Remote US" && NON_US.test(job.title) && !US.test(job.title)) where = "";
  if (!dropped && !where && !opts.keepAll) dropped = `location not remote US or one of your cities (${job.location || "unknown"})`;
  const age = job.posted ? Math.floor((Date.now() - Date.parse(`${job.posted}T00:00:00Z`)) / 864e5) : null;
  if (!dropped && !opts.keepAll && cfg.maxAgeDays && age !== null && age > cfg.maxAgeDays) dropped = `posted ${age} days ago`;

  const years = minYears(text);
  if (!dropped && years !== null && years > cfg.maxYears) dropped = `asks for ${years}+ years`;

  // ---- Resume score ----
  const has = resume.skills;
  const jd = findSkills(low);
  // A skill you lack that only ever appears next to one you have ("Python, Java, or Go") is an alternative, not a gap.
  const sentences = low.replace(/\be\.g\.|\bi\.e\.|\betc\./g, m => m.replace(/\./g, "")).split(/[\n;]|\.(?=\s|$)/);
  const haveCore = SKILLS.filter(k => k.core && has.has(k.name));
  const LANGS = new Set(PROFILE.alternatives ?? []);
  for (const name of [...jd]) {
    if (has.has(name) || !LANGS.has(name)) continue;
    const k = SKILLS.find(x => x.name === name)!;
    const hits = sentences.filter(x => k.re.test(x));
    const alt = (x: string) => haveCore.some(h => h.re.test(x)) && /\bor\b|\bany\b|one of|such as|\beg\b|similar|equivalent|at least one|like /.test(x);
    if (hits.length && hits.every(alt) && !k.re.test(title)) jd.delete(name);
  }

  const { lines, found } = splitParts(text);
  const partOf = (name: string): Part => {
    if (!found) return "required";
    const k = SKILLS.find(x => x.name === name)!;
    const parts = lines.filter(l => k.re.test(l.text.toLowerCase())).map(l => l.part);
    // nice only when every mention is in a nice-to-have part; stack named under "what you'll do" counts as required
    return parts.length && parts.every(p => p === "nice") && !k.re.test(title) ? "nice" : "required";
  };
  const required = [...jd].filter(s => partOf(s) === "required");
  const nice = [...jd].filter(s => partOf(s) !== "required");
  const w = (s: string) => (CORE.has(s) ? 2 : 1);
  const sum = (xs: string[]) => xs.reduce((a, s) => a + w(s), 0);
  const reqGot = sum(required.filter(s => has.has(s)));
  const niceGot = sum(nice.filter(s => has.has(s)));
  let reqCov = required.length ? reqGot / sum(required) : 0.6;
  if (!required.length) flags.push(L("要求部分没认出技能，简历分只是估计", "No skills recognized in the requirements; the resume score is a guess"));
  else if (required.length <= 2) flags.push(L(`职位只写了 ${required.length} 个能认出的技能，简历分参考价值低`, `Only ${required.length} recognizable skill(s) in the posting; the resume score says little`));
  const niceCov = nice.length ? niceGot / sum(nice) : 1;
  reqCov = Math.min(1, reqCov);

  const missingRequired = required.filter(s => !has.has(s));
  const missingNice = nice.filter(s => !has.has(s));
  // Titles that don't name this career ("Thermal Engineer") need enough of its skills in the posting to count.
  const field = PROFILE.fieldTitle;
  if (!dropped && field && !new RegExp(field, "i").test(job.title) && jd.size < 3) dropped = `not clearly a ${PROFILE.name} role (${jd.size} known skills in the posting)`;
  const langGap = (PROFILE.gapPenalty ?? []).filter(s => missingRequired.includes(s));
  if (langGap.length) flags.push(L(`要求里有你没写过的语言：${langGap.join(", ")}`, `Requires languages not on your resume: ${langGap.join(", ")}`));
  const resumeScore = clamp(75 * reqCov + 25 * niceCov - Math.min(30, langGap.length * 10));

  // ---- Fit score ----
  const entryTitle = ENTRY_TITLE.test(job.title) || (!!PROFILE.entryTitle && new RegExp(PROFILE.entryTitle, "i").test(job.title));
  const entryText = ENTRY_TEXT.test(text);
  const requireLevel = cfg.requireLevel ?? true;
  const experienced = cfg.level === "mid" || cfg.level === "senior";
  let level = years === null ? (entryTitle || entryText ? 50 : requireLevel ? 0 : 10) : years <= cfg.maxYears - 1 ? 45 : years <= cfg.maxYears ? 30 : 0;
  if ((entryTitle || entryText) && years !== null) level = Math.min(50, level + 10);
  // Mid and senior: the best fit asks for your range of years; new-grad wording is a weaker fit, not a stronger one.
  if (experienced) {
    const min = cfg.minYears ?? 0;
    level = years === null ? (entryTitle ? 15 : 30) : years > cfg.maxYears ? 0 : years >= min ? 50 : years >= min - 1 ? 35 : 20;
  }
  let cap = 100; // a posting that never says it's junior can't rank as a strong fit for a new grad
  if (years === null && !entryTitle && !entryText) {
    if (!experienced) cap = 69;
    flags.push(L("没写年限，也没写是初级岗", "No years or entry-level wording"));
    // No years stated, but the duties read senior (leading, mentoring, setting direction).
    const senior = experienced ? null : text.match(SENIOR_TEXT);
    const floor = payFloor(job.pay);
    if (!senior && !experienced && floor >= 180000) {
      level = 0; cap = 49;
      flags.push(L(`起薪 $${Math.round(floor / 1000)}K 以上，多半不是初级岗`, `Pay starts at $${Math.round(floor / 1000)}K+, likely not entry level`));
    }
    if (senior) {
      level = 0;
      flags.push(L(`职责读起来偏资深：“${senior[0].trim()}”`, `Duties read senior: "${senior[0].trim()}"`));
      if (!dropped && !opts.loose) dropped = `reads senior ("${senior[0].trim()}"; use --loose to include)`;
    } else if (requireLevel && !dropped && !opts.loose) dropped = "level unclear (use --loose to include)";
  }

  // Too few skills to compare: the resume score is mostly a guess, so it can't rank as Strong.
  if (!required.length) cap = Math.min(cap, 59);
  else if (required.length <= 2) cap = Math.min(cap, 69);

  const gradYear = cfg.graduation ? parseInt(cfg.graduation.slice(0, 4), 10) : Infinity;
  const gradYears = [...low.matchAll(/graduat[^.\n]{0,80}/g)].flatMap(m => [...m[0].matchAll(/20(2\d)/g)].map(y => 2000 + parseInt(y[1], 10)));
  if (/20(2[6-9])/.test(job.title) && !gradYears.length) gradYears.push(parseInt(job.title.match(/20(2[6-9])/)![0], 10));
  let gradPenalty = 0;
  if (gradYears.length && Math.min(...gradYears) > gradYear) {
    flags.push(L(`毕业时间要求像是 ${Math.min(...gradYears)}+，你是 ${cfg.graduation}，先确认资格`, `Graduation window looks like ${Math.min(...gradYears)}+ (you: ${cfg.graduation}); check eligibility`));
    gradPenalty = 40;
  }

  const loc = where ? 30 : 0;
  const b = PROFILE.bonus;
  const ai = !b ? 0 : (b.full ?? []).some(s => jd.has(s)) ? 20 : Math.min(20, (b.partial ?? []).filter(s => jd.has(s)).length * 10);
  const fitScore = clamp(level + loc + ai - gradPenalty);

  if (/on-?call/i.test(text)) flags.push(L("有 on-call", "Includes on-call"));
  if (/(not|unable|cannot|won't|will not)[^.]{0,30}sponsor/i.test(text)) flags.push(L("不办签证（你是否需要自己判断）", "No visa sponsorship"));

  const total = Math.min(cap, clamp(0.6 * resumeScore + 0.4 * fitScore));
  const label = total >= 70 ? "Strong" : total >= 50 ? "Good" : "Stretch";
  return {
    job, score: total, resumeScore, fitScore, label, where, years,
    required, nice, matched: [...jd].filter(s => has.has(s)), missingRequired, missingNice,
    keywords: dropped && !opts.keepAll ? [] : keywordGaps(found ? lines.filter(l => l.part !== "other").map(l => l.text).join("\n") || text : text, resume.text, job.company),
    flags, dropped,
  };
}

function clamp(n: number): number { return Math.max(0, Math.min(100, Math.round(n))); }
