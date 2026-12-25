// The player card's bio line (Adam 12-21): 6'10" · 239 lb · 23 yo · UCLA · 2024 R2 #41 · 3rd season, from data/players/bio.json through /api/player-bio. DOM-free and tested.
// A field nobody has is left out, never a dash or a guess; with nothing known there is no line. His age is worked out from his birth date on the day shown, so it is never stored.
import { esc } from "./board-util.js?v=8ec93d6e29cf";

const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th")}`;
const isInt = (v) => Number.isInteger(v);

/** His age in whole years on the day nowMs falls on, from "YYYY-MM-DD"; null when there is no usable date. */
export function ageOn(dob, nowMs) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob ?? "");
  if (!m || !Number.isFinite(nowMs)) return null;
  const n = new Date(nowMs);
  const years = n.getFullYear() - Number(m[1]);
  const before = n.getMonth() + 1 < Number(m[2]) || (n.getMonth() + 1 === Number(m[2]) && n.getDate() < Number(m[3]));
  return years - (before ? 1 : 0);
}

/** The two halves of the line as lists of words: { a: height, weight, age; b: college (else country), draft, season }. A half may be empty. bio: the file's entry for him, or null. */
export function bioParts(bio, nowMs = Date.now()) {
  if (!bio || typeof bio !== "object") return { a: [], b: [] };
  const a = [],
    b = [];
  if (isInt(bio.height_in)) a.push(`${Math.floor(bio.height_in / 12)}'${bio.height_in % 12}"`);
  if (isInt(bio.weight_lb)) a.push(`${bio.weight_lb} lb`);
  const age = ageOn(bio.dob, nowMs);
  if (age !== null && age >= 0) a.push(`${age} yo`);
  const school =
    typeof bio.college === "string" && bio.college ? bio.college : typeof bio.country === "string" ? bio.country : "";
  if (school) b.push(school);
  if (bio.draft === null) b.push("Undrafted");
  else if (bio.draft && isInt(bio.draft.year) && isInt(bio.draft.round) && isInt(bio.draft.pick))
    b.push(`${bio.draft.year} R${bio.draft.round} #${bio.draft.pick}`);
  if (isInt(bio.seasons)) b.push(bio.seasons <= 1 ? "Rookie" : `${ordinal(bio.seasons)} season`);
  return { a, b };
}

/** The line's markup, or "" with nothing known. The first half is in the text colour, the second muted, the dots muted; the phone breaks it into the two halves (phone.css). */
export function bioHtml(bio, nowMs = Date.now()) {
  const { a, b } = bioParts(bio, nowMs);
  const dot = `<i class="bd">·</i>`;
  const half = (words, cls) => (words.length ? `<span class="bh ${cls}">${words.map(esc).join(dot)}</span>` : "");
  const one = half(a, "bh1"),
    two = half(b, "bh2");
  return one || two ? `<div class="bio">${one}${one && two ? `<i class="bd bsep">·</i>` : ""}${two}</div>` : "";
}
