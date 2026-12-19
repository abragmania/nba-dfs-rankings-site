// The player card's figures (Adam 3:21 PM 12-09 direction A; 3:20-3:33 PM 12-10, mock-up card A): three tight sections, Minutes, DK per minute, Projection & ownership, each with a header row
// (accent bar, label, "Ours" and "TwoGun" column labels), ours in the first number column and TwoGun's in the right-hand one in the TwoGun tint. The long explanations are hover titles on the label,
// not lines under it. It holds what the Player list no longer shows: TwoGun's minutes and TG%, usual minutes, usage and the Min % and Max % boxes (row-limits.js; the same data-edit boxes the list
// had, opened by cell-editor.js). The Opponent row is followed by one chip per stat (opp-view.js oppChipsHtml), shaded green when the defense is weak on it and red when strong. DOM-free strings,
// tested in node; a missing figure is the board's dash with its reason, never zero and never another man's (RULES R1, G62).
import { esc, wholeText, sgnMin, figSourceWord } from "./board-util.js";
import { minGapOf, gapTitle, minChg, dkTonight, noTonight } from "./player-table.js";
import { tgMin } from "./lineup-proposals.js";
import { isNum, valuePer1k } from "./figures.js";
import { dcls } from "./console-model.js";
import { buildRows, bigOutOf, effectsOf, oppChipsHtml, dkText, stepPcts, shade, pctText } from "./opp-view.js";
import { limitBoxHtml } from "./row-limits.js";

/** TwoGun's own projection: its tg_projection, or the board's projection when TwoGun's is the figure on show (never his typed number as TwoGun's). */
export const tgProj = (p) =>
  "tg_projection" in p ? p.tg_projection : figSourceWord(p, "proj") === "TwoGun" ? p.projection : null;
/** TwoGun's DK/min: his projection over his minutes, or null with the reason. */
export function tgRate(p) {
  const pr = tgProj(p),
    m = tgMin(p);
  if (!isNum(pr)) return { value: null, why: "no TwoGun projection in this pull, so no TwoGun DK/min" };
  if (!isNum(m)) return { value: null, why: "no TwoGun minutes in this pull, so no TwoGun DK/min" };
  return m > 0 ? { value: pr / m, why: null } : { value: null, why: "on 0 TwoGun minutes, so no TwoGun DK/min" };
}

/** Which sections are open (Adam 4:02 PM 12-10): DK per minute open, Minutes and Projection & ownership closed; his choice is kept in the browser's localStorage across cards and reloads. */
export const SEC_DEFAULT = Object.freeze({ min: false, rate: true, proj: false });
export const SEC_KEY = "nbadfs.card.sections";
/** The open/closed choice from a storage (localStorage or a stand-in): the default for any section it does not hold as true or false; an unreadable value is the default, never a throw. */
export function readSecOpen(storage) {
  let saved = null;
  try {
    saved = JSON.parse(storage?.getItem(SEC_KEY) ?? "null");
  } catch (e) {
    saved = null;
  } // a corrupt value: the defaults stand
  const ok =
    saved && typeof saved === "object"
      ? Object.entries(saved).filter(([k, v]) => k in SEC_DEFAULT && typeof v === "boolean")
      : [];
  return { ...SEC_DEFAULT, ...Object.fromEntries(ok) };
}
/** Remembers one section's choice; returns the new whole state. */
export function writeSecOpen(storage, key, open) {
  const next = { ...readSecOpen(storage), [key]: Boolean(open) };
  storage?.setItem(SEC_KEY, JSON.stringify(next));
  return next;
}

/** One collapsible section: its summary line (accent bar, name, the key figures when shut, the column labels when open: Ours, or Yours / TwoGun when the board's figure is that: figSourceWord, and TwoGun), then its rows. */
const section = (key, name, figs, rows, open, whose = "Ours") =>
  `<details class="cfd" data-sec="${key}"${open ? " open" : ""}><summary><i class="cfbar"></i><span class="cfl">${esc(name)}</span><span class="cfs">${figs}</span><span class="cfcols"><b>${esc(whose || "Ours")}</b><b class="t">TwoGun</b></span></summary><table class="cf-tbl"><colgroup><col><col><col></colgroup><tbody>${rows.join("")}</tbody></table></details>`;
/** A summary figure: label and bold value (value is html). */
const fg = (label, v, cls = "") =>
  `<span class="cff${cls ? ` ${cls}` : ""}">${label ? `<i>${label}</i> ` : ""}<b>${v}</b></span>`;
/** One figure row: label (its explanation is the hover title, never a line under it), ours, TwoGun's (html, already escaped or the dash). mark: html after the label (a gap mark, tonight's move). */
const row = ({ label, labelHtml = "", note = "", mark = "", ours, tg = "", cls = "", span = false }) =>
  `<tr${cls ? ` class="${cls}"` : ""}><td${note ? ` title="${esc(note)}"` : ""}>${labelHtml || esc(label)}${mark}</td>${span ? `<td colspan="2">${ours}</td>` : `<td>${ours}</td><td class="t">${tg}</td>`}</tr>`; // span: the cell runs under both number columns (the exposure boxes, VQA 12-10)

/** The Minutes section: tonight's (ours and TwoGun's, with the gap mark; how our minutes were set on hover) and usual minutes with tonight's move from them beside the label. */
function minutesRows(p, num, off) {
  const gap = minGapOf(p),
    chg = minChg(p),
    basis = p.ours?.basis,
    tier = p.ours?.tier,
    cap = p.ours?.ceiling;
  const warn = gap ? ` <i class="gapw" title="${esc(gapTitle(gap))}">⚠</i>` : "";
  const moved =
    chg === null || !isNum(p.min_usual)
      ? ""
      : ` <i class="${dcls(chg)}" title="Tonight's minutes minus his usual (healthy) minutes">${sgnMin(chg)}</i>`;
  const how = [
    typeof basis === "string" && basis ? `basis: ${basis}` : "",
    tier ? `tier ${tier}` : "",
    isNum(cap) ? `cap ${wholeText(cap)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return [
    row({
      label: "Tonight",
      note: how ? `Minutes tonight (${how})` : "Minutes tonight",
      mark: moved + warn,
      ours: num(p.minutes, wholeText, "no projected minutes in this pull"),
      tg: num(tgMin(p), wholeText, "no TwoGun minutes in this pull"),
    }),
    row({
      label: "Usual (healthy)",
      note: `${p.min_usual_basis ?? "his healthy-minutes figure"}; tonight's move from it is shown on the Tonight row`, // min_usual_basis: our box scores', on a night TwoGun's board is not up (slate/own-usual.js)
      ours: num(p.min_usual, wholeText, off ?? p.min_usual_note ?? "no usual minutes for him in this slate"),
    }),
  ];
}

/** The DK per minute section: the season's, the build (base rate, opponent net with its stat chips, pace, usage with who is out, ...) and tonight's total (ours: the board's projection over its minutes, or the build's sum; TwoGun's: his projection over his minutes). */
function rateRows(p, num, off, dash, big) {
  const e = effectsOf(p),
    ton = dkTonight(p),
    tg = tgRate(p),
    tag = p.dk_per_min_tag
      ? `<sup title="${p.dk_per_min_tag === "LY" ? "last season's figure" : `${esc(p.dk_per_min_tag)} sample`}">${esc(p.dk_per_min_tag)}</sup>`
      : "";
  // The double-double bonus takes no row of its own (Adam 6:42 PM 12-10): a tiny dim note on the Tonight row, and in its hover; the bonus sits inside the Past seasons + DD bonus row (Adam 5:20 PM 12-14), so the rows add up to Tonight.
  const dd = e?.bonus?.state === "on" ? dkText(Math.round(e.bonus.dk * 1000)) : null;
  const build = buildRows(p, dash, big).filter((r) => r.key !== "bonus"),
    sum = e ? build.find((r) => r.cls === "csum") : null,
    steps = e ? build.filter((r) => r.cls !== "csum") : build;
  const sumNum = sum ? Number(String(sum.ours).replace(/<[^>]*>/g, "")) : null;
  const typed = e && ton !== null && Math.abs(ton - e.total) > 0.005; // his own numbers moved tonight's figure off our rate: the row keeps our figure, his shows only in the DK/min box at the top (Adam 5:51 PM 12-15)
  const rows = [
    row({
      label: "Season",
      mark: isNum(p.dk_per_min) ? tag : "",
      ours: num(p.dk_per_min, (v) => v.toFixed(3), p.dk_per_min_note ?? "no DK points per minute from the server"),
    }),
  ];
  for (const r of steps) {
    rows.push(row({ ...r, cls: r.cls ?? "" }));
    if (/^Opponent/.test(r.label))
      rows.push(`<tr class="cfx"><td colspan="2">${oppChipsHtml(p)}</td><td class="t"></td></tr>`);
  }
  const note = `Tonight's DK/min: his projection ÷ his minutes${dd === null ? "" : `; the rows above add up to it (the double-double bonus ${dd} is inside Past seasons + DD bonus)`}; TwoGun's is his projection ÷ his minutes`;
  const ours = typed && Number.isFinite(sumNum) ? sumNum : (ton ?? (Number.isFinite(sumNum) ? sumNum : null)),
    total = ours,
    d = total !== null && isNum(p.dk_per_min) ? total - p.dk_per_min : null;
  const vs =
    (d === null
      ? ""
      : ` <i class="${dcls(d)}" title="Tonight's DK/min minus his season DK/min">${dkText(Math.round(d * 1000))}</i>`) +
    // Tonight's move from his season rate as a percent beside the bump (Adam 3:30 PM 12-14); the double-double bonus stays in the hover only.
    (d === null || !(p.dk_per_min > 0)
      ? ""
      : ` <i class="${dcls(d)}" title="Tonight's DK/min against his season DK/min">${pctText(Math.round((d / p.dk_per_min) * 1000))}</i>`);
  rows.push(
    row({
      label: "Tonight",
      note,
      mark: vs,
      ours:
        ours === null ? num(null, String, off ?? noTonight(p)) : `<b>${ours.toFixed(3)}</b>`,
      tg: tg.value === null ? num(null, String, tg.why) : tg.value.toFixed(3),
      cls: "csum",
    }),
  );
  return { rows, total, tgv: tg.value };
}

/** The shut summary lines (Adam 4:02 PM 12-10): the section's key figures on one line, a missing one the board's dash with its reason, the step effects shaded like the chips. */
function summaries(p, num, dash, rate) {
  const chg = minChg(p),
    s = stepPcts(p),
    tgm = tgMin(p),
    ours = isNum(p.value) ? p.value : valuePer1k(p.projection, p.salary),
    tgv = valuePer1k(tgProj(p), p.salary);
  const eff = (label, t, why) =>
    t === null || t === undefined ? fg(label, dash(why)) : fg(label, pctText(t), `oxn ${shade(t)}`);
  const none = "no DK/min build of ours for him";
  return {
    min: [
      fg("", num(p.minutes, wholeText, "no projected minutes in this pull")),
      fg("TG", num(tgm, wholeText, "no TwoGun minutes in this pull")),
      chg === null || !isNum(p.min_usual)
        ? fg("", dash("no usual minutes to compare with"))
        : fg("", `<span class="${dcls(chg)}">${sgnMin(chg)}</span> vs usual`),
    ],
    rate: [
      fg("", rate.total === null ? dash("no DK/min tonight") : rate.total.toFixed(3)),
      fg("TG", rate.tgv === null ? dash("no TwoGun DK/min") : rate.tgv.toFixed(3)),
      eff("opp", s?.opp, none),
      eff("pace", s?.pace, s ? "pace is not in this build of his rate" : none),
      eff("usage", s?.usage, s ? "no usage step in this build of his rate" : none),
    ],
    proj: [
      fg(
        "",
        num(p.projection, (v) => v.toFixed(1), "no projection in this pull"),
      ),
      fg(
        "TG",
        num(tgProj(p), (v) => v.toFixed(1), "no TwoGun projection in this pull"),
      ),
      fg(
        "value",
        num(ours, (v) => v.toFixed(2), "no projection or salary, so no value"),
      ),
      fg(
        "AB%",
        num(p.solo_own, (v) => v.toFixed(1), "no AB% for him"),
      ),
      fg(
        "TG%",
        num(p.tg_own, (v) => v.toFixed(1), "no TwoGun ownership for him"),
      ),
    ],
  };
}

/** The Projection & ownership section: projection, its value per $1,000, AB% against TwoGun's TG%, Comb%, then the Min % and Max % boxes (this mode's; none for a man off the slate's pool). */
function ownRows(p, num, limits, off) {
  const pct = (v, why) => num(v, (x) => `${x.toFixed(1)}%`, why),
    val = (v) => v.toFixed(2);
  const boxes =
    p.dk_id == null
      ? num(null, String, "he is on the Out list, not in this slate's player pool")
      : `<span class="cflim">${limitBoxHtml("min", p.dk_id, limits)}<i>/</i>${limitBoxHtml("max", p.dk_id, limits)}</span>`;
  const ours = isNum(p.value) ? p.value : valuePer1k(p.projection, p.salary),
    tgv = valuePer1k(tgProj(p), p.salary);
  return [
    row({
      label: "Projection",
      ours: num(p.projection, (v) => v.toFixed(1), p.proj_note ?? "no projection in this pull"),
      tg: num(tgProj(p), (v) => v.toFixed(1), "no TwoGun projection in this pull"),
    }),
    row({
      label: "Value",
      note: "projection per $1,000 of salary",
      ours: num(ours, val, off ?? "no projection or salary, so no value"),
      tg: num(tgv, val, "no TwoGun projection or no salary, so no TwoGun value"),
    }),
    row({
      label: "AB%",
      note: "TwoGun has one ownership figure (TG%)",
      ours: pct(p.solo_own, p.solo_own_note ?? "no AB% for him"),
      tg: pct(p.tg_own, "no TwoGun ownership for him"),
    }),
    row({ label: "Comb%", ours: pct(p.proj_own, "no projected ownership in this pull") }),
    row({
      label: "Min / Max exposure",
      note: "share of this mode's lineups; click a box to type a percent",
      ours: boxes,
      cls: "cflimr",
      span: true,
    }),
  ];
}

/** The card's figures: three collapsible sections. ctx: { dash(title), limits (dk_id -> { min, max }: the mode in force, row-limits.js), open ({ min, rate, proj }: which are open; default SEC_DEFAULT) }. */
export function cardFiguresHtml(p, { dash, limits = {}, open = SEC_DEFAULT, mates = null }) {
  const off = p.dk_id == null ? "he is on the Out list, not in this slate's player pool" : null;
  const num = (v, f, why) => (isNum(v) ? f(v) : dash(off ?? why));
  const mw = isNum(p.minutes) ? figSourceWord(p, "min") : "",
    pw = isNum(p.projection) ? figSourceWord(p, "proj") : "";
  const rate = rateRows(p, num, off, dash, bigOutOf(mates)),
    sm = summaries(p, num, dash, rate),
    line = (a) => a.join(`<span class="cfdot">·</span>`);
  const o = { ...SEC_DEFAULT, ...open };
  return (
    `<div class="psec cfig">${section("min", "Minutes", line(sm.min), minutesRows(p, num, off), o.min, mw)}${section("rate", "DK per minute", line(sm.rate), rate.rows, o.rate, pw || mw)}` +
    `${section("proj", "Projection & ownership", line(sm.proj), ownRows(p, num, limits, off), o.proj, pw)}</div>`
  );
}
