// The player card's figures (Adam 3:21 PM 12-09, direction A; mock-up card): one plain compact table in groups, Minutes, DK per minute, DK/min build, Projection, Ownership, our figure
// in the first number column and TwoGun's always in the right-hand one, in the TwoGun tint. It holds what the Player list no longer shows: TwoGun's minutes and TG%, usual minutes,
// usage and the Min % and Max % boxes (row-limits.js; the same data-edit boxes the list had, opened by cell-editor.js). DOM-free strings, tested in node; a missing figure is the
// board's dash with its reason, never zero and never another man's (RULES R1, G62).
import { esc, dec1, figSourceWord } from "./board-util.js";
import { minGapOf, gapTitle, minChg, dkTonight, noTonight } from "./player-table.js";
import { tgMin } from "./lineup-proposals.js";
import { isNum } from "./figures.js";
import { sgn, dcls } from "./console-model.js";
import { buildRows, effectsOf } from "./opp-view.js";
import { limitBoxHtml } from "./row-limits.js";

/** TwoGun's own projection: its tg_projection, or the board's projection when TwoGun's is the figure on show (never his typed number as TwoGun's). */
export const tgProj = (p) => ("tg_projection" in p ? p.tg_projection : figSourceWord(p, "proj") === "TwoGun" ? p.projection : null);
/** TwoGun's DK/min: his projection over his minutes, or null with the reason. */
export function tgRate(p) {
  const pr = tgProj(p), m = tgMin(p);
  if (!isNum(pr)) return { value: null, why: "no TwoGun projection in this pull, so no TwoGun DK/min" };
  if (!isNum(m)) return { value: null, why: "no TwoGun minutes in this pull, so no TwoGun DK/min" };
  return m > 0 ? { value: pr / m, why: null } : { value: null, why: "on 0 TwoGun minutes, so no TwoGun DK/min" };
}

/** A group's head row: its name, then whose the first column is (Ours, or Yours / TwoGun when the board's figure is that: figSourceWord) and TWOGUN (none when TwoGun has no figure in the group). */
const head = (name, tg = true, whose = "Ours") => `<tr class="cfh"><th>${esc(name)}</th><th>${esc(whose || "Ours")}</th><th class="t">${tg ? "TwoGun" : ""}</th></tr>`;
/** One figure row: label (with a small note under it), ours, TwoGun's (html, already escaped or the dash). mark and noteHtml: html after the label and in the note (a gap mark, tonight's move), so the
 *  number columns hold numbers alone and line up (VQA 12-09). */
const row = ({ label, note = "", noteHtml = "", mark = "", ours, tg = "", cls = "" }) => `<tr${cls ? ` class="${cls}"` : ""}><td>${esc(label)}${mark}${note || noteHtml ? `<small>${esc(note)}${noteHtml}</small>` : ""}</td><td>${ours}</td><td class="t">${tg}</td></tr>`;

/** The Minutes group: tonight's (ours and TwoGun's, with the gap mark), usual minutes with tonight's move from them, and how our minutes were set. */
function minutesRows(p, num, off, dash) {
  const gap = minGapOf(p), chg = minChg(p), basis = p.ours?.basis, tier = p.ours?.tier, cap = p.ours?.ceiling;
  const warn = gap ? ` <i class="gapw" title="${esc(gapTitle(gap))}">⚠</i>` : "";
  const moved = chg === null ? "" : ` · tonight <i class="${dcls(chg)}" title="Tonight's minutes minus his usual">${sgn(chg)}</i>`;
  const how = [tier ? `tier ${tier}` : "", isNum(cap) ? `cap ${dec1(cap)}` : ""].filter(Boolean).join(", ");
  return [
    row({ label: "Minutes tonight", mark: warn, ours: num(p.minutes, dec1, "no projected minutes in this pull"), tg: num(tgMin(p), dec1, "no TwoGun minutes in this pull") }),
    row({ label: "Mins (usual)", note: "his healthy-minutes figure", noteHtml: isNum(p.min_usual) ? moved : "", ours: num(p.min_usual, dec1, off ?? p.min_usual_note ?? "no usual minutes for him in this slate") }),
    row({ label: "Basis", note: how, ours: typeof basis === "string" && basis ? `<span class="cfw">${esc(basis)}</span>` : dash(off ?? "no minutes basis on his row"), cls: "cfb" }),
  ];
}

/** The DK per minute group: tonight's (ours: the board's projection over its minutes; TwoGun's: his projection over his minutes) and the season's. */
function rateRows(p, num, off) {
  const ton = dkTonight(p), tg = tgRate(p), tag = p.dk_per_min_tag ? `<sup title="${p.dk_per_min_tag === "LY" ? "last season's figure" : `${esc(p.dk_per_min_tag)} sample`}">${esc(p.dk_per_min_tag)}</sup>` : "";
  return [
    // three decimals, as the DK/min build below writes them (VQA 12-09)
    row({ label: "DK/min tonight", note: "TwoGun = his projection ÷ his minutes", ours: ton === null ? num(null, String, off ?? noTonight(p)) : ton.toFixed(3), tg: tg.value === null ? num(null, String, tg.why) : tg.value.toFixed(3) }),
    row({ label: "Season DK/min", mark: isNum(p.dk_per_min) ? tag : "", ours: num(p.dk_per_min, (v) => v.toFixed(3), p.dk_per_min_note ?? "no DK points per minute from the server") }),
  ];
}

/** The Ownership group: AB% and Comb% against TwoGun's one figure, then the Min % and Max % boxes (this mode's; none for a man off the slate's pool). */
function ownRows(p, num, limits) {
  const pct = (v, why) => num(v, (x) => `${x.toFixed(1)}%`, why), tg = pct(p.tg_own, "no TwoGun ownership for him");
  const boxes = p.dk_id == null ? num(null, String, "he is on the Out list, not in this slate's player pool") : `<span class="cflim">${limitBoxHtml("min", p.dk_id, limits)}<i>/</i>${limitBoxHtml("max", p.dk_id, limits)}</span>`;
  return [
    row({ label: "AB%", note: "TwoGun has one figure (TG%)", ours: pct(p.solo_own, p.solo_own_note ?? "no AB% for him"), tg }),
    row({ label: "Comb%", ours: pct(p.proj_own, "no projected ownership in this pull"), tg }),
    row({ label: "Min / Max exposure", note: "share of this mode's lineups; click a box to type a percent", ours: boxes, cls: "cflimr" }),
  ];
}

/** The card's figures table. ctx: { dash(title), limits (dk_id -> { min, max }: the mode in force, row-limits.js) }. */
export function cardFiguresHtml(p, { dash, limits = {} }) {
  const off = p.dk_id == null ? "he is on the Out list, not in this slate's player pool" : null;
  const num = (v, f, why) => (isNum(v) ? f(v) : dash(off ?? why));
  const e = effectsOf(p), ton = dkTonight(p), typed = e && ton !== null && Math.abs(ton - e.total) > 0.005; // his own numbers moved tonight's figure off our rate: said on the sum row
  const build = buildRows(p, dash).map((r) => row({ ...r, cls: r.cls ?? "", ...(r.cls === "csum" && typed ? { note: `the board's DK/min tonight is ${ton.toFixed(2)}: your typed projection, minutes or DK/min` } : {}) }));
  const usage = row({ label: "Usage %", ours: num(p.usage, (v) => `${v.toFixed(1)}%`, p.usage_note ?? "no usage rate from the server") });
  const proj = row({ label: "Projection", ours: num(p.projection, (v) => v.toFixed(1), p.proj_note ?? "no projection in this pull"), tg: num(tgProj(p), (v) => v.toFixed(1), "no TwoGun projection in this pull") });
  const mw = isNum(p.minutes) ? figSourceWord(p, "min") : "", pw = isNum(p.projection) ? figSourceWord(p, "proj") : "";
  return `<div class="psec cfig"><table class="cf-tbl"><tbody>${head("Minutes", true, mw)}${minutesRows(p, num, off, dash).join("")}${head("DK per minute", true, pw || mw)}${rateRows(p, num, off).join("")}`
    + `${head("DK/min build", false)}${build.join("")}${usage}${head("Projection", true, pw)}${proj}${head("Ownership")}${ownRows(p, num, limits).join("")}</tbody></table></div>`;
}
