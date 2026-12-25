// How much an Out man matters (Adam 4:12 PM 12-10: "REALLY EMPHASIZE the most significant injuries, show the totally insignificant ones and have a couple different modes in between"; 4:29 PM 12-10: how good and
// how central he is when healthy, defence and offence both, "don't overthink", so a defender like Duren counts). Score = role minutes x (1 + BPM/10), BPM floored at -5 and taken from his last 10 games played
// (server/boxes/impact-games.js); usage 28%+ lifts him one tier. No long-absence demotion: a man out all year is still a good player.
import { esc, wholeText } from "./board-util.js?v=1f6e7859c46b";

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
/** Score cuts for MAJOR, KEY and MINOR (below MINOR is negligible), the BPM floor and the usage that lifts a tier (Adam 4:12 and 4:29 PM 12-10). */
export const MAJOR_SCORE = 40,
  KEY_SCORE = 22,
  MINOR_SCORE = 8,
  BPM_FLOOR = -5,
  USG_LIFT = 28;
export const TIER_WORD = { 1: "MAJOR", 2: "KEY", 3: "MINOR", 4: "" };
const NO_FIGURE = "no games for the team this season or last";

/**
 * man: { role_min, bpm (null when unknown), usg (null when unknown), games (played this season), last_season (games taken from last season) } or null -> { tier 1..4, why }. No figure: tier 4 with the
 * reason, never a stood-in zero. Pure.
 */
export function outImpact(man) {
  const m = man?.role_min;
  if (!isNum(m) || m <= 0) return { tier: 4, why: NO_FIGURE };
  const bpm = isNum(man.bpm) ? man.bpm : null,
    u = isNum(man.usg) ? man.usg : null;
  const score = m * (1 + (bpm === null ? 0 : Math.max(bpm, BPM_FLOOR)) / 10);
  let tier = score >= MAJOR_SCORE ? 1 : score >= KEY_SCORE ? 2 : score >= MINOR_SCORE ? 3 : 4;
  if (u !== null && u >= USG_LIFT && tier > 1) tier -= 1;
  const g = isNum(man.games) ? man.games : null;
  const why = [
    `${wholeText(m)} min a game played`,
    bpm === null ? "BPM unknown" : `BPM ${bpm >= 0 ? "+" : ""}${bpm.toFixed(1)}`,
    u === null ? "usage unknown" : `usage ${Math.round(u)}%`,
    g === null
      ? null
      : `${g} games this season${man.last_season > 0 ? `, ${man.last_season} of the 10 read from last season` : ""}`,
  ]
    .filter(Boolean)
    .join(", ");
  return { tier, why };
}

/** The impact of a board man p: from the figures the Console's inputs attach (p.impact_in); a man with none is tier 4 with the reason. */
export const impactOf = (T, id, p) => outImpact(p?.impact_in ?? null);

/** The tag's HTML for a tier ("" for tier 4), the status word of a Questionable or Doubtful man kept beside it. */
export function impactTag(imp, status = "") {
  const w = TIER_WORD[imp.tier],
    s = /^(questionable|doubtful)/i.test(String(status).trim()) ? String(status).trim() : "";
  return `${w ? `<span class="imp-tag imp-t${imp.tier}">${w}</span>` : ""}${s ? `<span class="imp-st">${esc(s)}</span>` : ""}`;
}
