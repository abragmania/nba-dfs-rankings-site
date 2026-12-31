// The Player list's Opp and Pace figures and the opponent breakdown under a row (Adam 3:21 PM 12-09, direction A; mock-ups listA and card), on the desktop list, the phone and iPad
// rows and the player card. Every figure is read from his rate's step effects (rate-effects.js, on the board row as our_rate.effects); a percent is a step's DK/min over his DK/min before
// tonight's game (effects.before), so the parts and their net share one base. The net shown is the sum of the parts as shown (each rounded first), so the parts on screen add up to it.
// A step his rate was made without says "not in build" ("n/a" in the narrow Pace cell), a factor with no figure is the dash with its reason, never a 0 (G62). Pure strings and one open-row set; tests/rate_effects.test.mjs.
import { esc } from "./board-util.js?v=42e9ee19e109";
import { OPP_PARTS } from "./rate-effects.js?v=42e9ee19e109";
import { NEW_OUT_GAMES } from "./inj-model.js?v=42e9ee19e109";

const LABEL = Object.fromEntries(OPP_PARTS);
/** His step effects from the board row, or null. */
export const effectsOf = (p) => p?.our_rate?.effects ?? p?.ours?.our_rate?.effects ?? null;
/** Why a man has no effects, for the dash's hover. */
export const noEffects = (p) =>
  `no DK/min build of ours for him${p?.our_rate?.why ? `: ${String(p.our_rate.why).replace(/^no DK\/min of (ours|his own): /, "")}` : ""}`;

const thou = (v) => Math.round(v * 1000),
  tenths = (dk, before) => (before > 0 ? Math.round((dk / before) * 1000) : null);
const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "");
/** A signed figure from whole thousandths (DK/min) or tenths (percent): "+0.024", "−3.5%", "0.0%". */
export const dkText = (k) => `${sign(k)}${(Math.abs(k) / 1000).toFixed(3)}`;
export const pctText = (t) => `${sign(t)}${(Math.abs(t) / 10).toFixed(1)}%`;
const dirCls = (n) => (n > 0 ? "fx-up" : n < 0 ? "fx-dn" : "fx-z"); // green up, red down, grey none (board-cells.css; own names, as .up flips a sort arrow)

/** One step as shown: { key, label, state, k (DK/min in thousandths), t (percent in tenths, null with no base), factor, why }. */
const shownStep = (x, label, before) => ({
  key: x.key ?? label,
  label,
  state: x.state,
  factor: x.factor ?? null,
  why: x.why ?? "",
  outs: x.outs ?? null,
  outIds: x.out_ids ?? null,
  k: x.state === "on" && x.dk !== null ? thou(x.dk) : 0,
  t: x.state === "on" && x.dk !== null ? tenths(thou(x.dk) / 1000, before) : null,
});

/**
 * The opponent's parts as shown and their net: { parts: [shownStep], k, t, any } (k, t: the sums of the parts as shown; any: at least one part is on). e: effectsOf. Pure.
 */
export function oppShown(e) {
  const parts = e.opp.parts.map((x) => shownStep(x, LABEL[x.key], e.before)),
    on = parts.filter((x) => x.state === "on");
  return {
    parts,
    k: on.reduce((s, x) => s + x.k, 0),
    t: on.some((x) => x.t === null) ? null : on.reduce((s, x) => s + x.t, 0),
    any: on.length > 0,
  };
}

/** The other steps, in the separate group after the opponent's (not labelled opponent): pace, usage boost, double-double bonus, and the third-year step when his rate has one. */
export function otherShown(e) {
  return [
    ["pace", "Pace", e.pace],
    ["usage", "Usage boost", e.usage],
    ["bonus", "Dbl-dbl bonus", e.bonus],
    ["adjust", "Third-year step", e.adjust],
  ]
    .filter(([, , x]) => x)
    .map(([key, label, x]) => shownStep({ ...x, key }, label, e.before));
}

const factorWord = (x) => (x.factor === null ? "" : ` (factor ${x.factor.toFixed(3)})`);
/** A step's figure: signed percent on; "not in build" (short: "n/a", the list's narrow Pace cell) when his rate was made without it, never "setting off" (VQA 12-09: a slate built before a
 *  setting went on keeps its build); the dash with the reason missing. (The league environment row was deleted, Adam 9:03 AM 12-10.) */
function stepFig(x, dash, short = false) {
  if (x.state === "off")
    return `<span class="fx-z fx-off" title="${esc(x.why)}">${short ? "n/a" : "not in build"}</span>`;
  if (x.state === "missing") return dash(x.why);
  return x.t === null
    ? dash("no DK/min before tonight's game to size it")
    : `<span class="${dirCls(x.t)}" title="${esc(`${x.why}${factorWord(x)}`)}">${pctText(x.t)}</span>`;
}
const stepSub = (x) => (x.state === "on" ? `${dkText(x.k)} DK/min` : x.state === "off" ? "" : "no figure");

/** The figure the Opp column sorts on: the net percent as shown (tenths), null with none (a blank sorts last). */
export function oppSort(p) {
  const e = effectsOf(p),
    s = e ? oppShown(e) : null;
  return s?.any ? s.t : null;
}
/** The figure the Pace column sorts on: pace's percent (tenths), null when off or missing. */
export function paceSort(p) {
  const e = effectsOf(p);
  return e && e.pace.state === "on" ? shownStep({ ...e.pace, key: "pace" }, "Pace", e.before).t : null;
}

/** The Opp cell's inside: the net as a small toggle (▸ shut, ▾ open), or the dash with its reason. */
export function oppCellInner(p, open, dash) {
  const e = effectsOf(p);
  if (!e) return dash(noEffects(p));
  const s = oppShown(e);
  const why = e.opp.parts.find((x) => x.state === "missing")?.why;
  if (!s.any) return dash(`no opponent factor in his rate tonight${why ? `: ${why}` : ""}`);
  if (s.t === null) return dash("no DK/min before tonight's game to size the opponent's effect");
  const id = esc(p.dk_id);
  return `<button type="button" class="oppb ${dirCls(s.t)}${open ? " open" : ""}" data-oppx="${id}" aria-expanded="${open}" title="${esc(`Net opponent effect on his DK/min: ${dkText(s.k)} (${pctText(s.t)}). Click for each factor`)}">${pctText(s.t)}</button>`;
}

/** The Pace cell's inside: pace's effect on his DK/min as a signed percent, "n/a" when his rate was made without it (its hover says why), or the dash. */
export function paceCellInner(p, dash) {
  const e = effectsOf(p);
  return e ? stepFig(shownStep({ ...e.pace, key: "pace" }, "Pace", e.before), dash, true) : dash(noEffects(p));
}

/** One labelled figure of the breakdown: label, signed percent (or off), its DK/min under it. */
const cellOf = (x, dash) =>
  `<div class="of"><small>${esc(x.label)}</small><span>${stepFig(x, dash)}</span><em>${esc(stepSub(x))}</em></div>`;

/** The breakdown's head line: whose DK/min, the opponent, the net and the base it is a percent of. */
function headOf(p, e, s) {
  const opp = p.opponent ? ` · ${esc(p.opponent)} defense` : "";
  return `<h5>Opponent effect on <b>${esc(p.name)}</b> DK/min${opp} · net <span class="${dirCls(s.t ?? 0)}">${s.t === null ? "—" : pctText(s.t)}</span> (${dkText(s.k)} DK/min on ${e.before.toFixed(3)})</h5>`;
}

/** The breakdown under an open row (desktop): a table row spanning every column, the seven opponent parts, then the other steps in their own group. cols: how many columns the table draws. */
export function oppStripHtml(p, cols, dash) {
  const e = effectsOf(p);
  if (!e) return "";
  const s = oppShown(e),
    other = otherShown(e);
  return `<tr class="oppx" data-oppx-of="${esc(p.dk_id)}"><td class="det" colspan="${cols}"><div class="ox" style="--on:${other.length}">${headOf(p, e, s)}${s.parts.map((x) => cellOf(x, dash)).join("")}<div class="osep"></div>${other.map((x) => cellOf(x, dash)).join("")}</div></td></tr>`;
}

/** The phone and iPad row's Opp and Pace line, with the same breakdown under it when open (a compact two-column grid). tail: markup at the line's right end (the row's minutes stepper). */
export function phoneOppHtml(p, open, dash, tail = "") {
  const e = effectsOf(p);
  const line = `<div class="ph-ox"><span>Opp ${oppCellInner(p, open, dash)}</span><span>Pace <b>${paceCellInner(p, dash)}</b></span>${tail}</div>`;
  if (!open || !e) return line;
  const s = oppShown(e);
  return `${line}<div class="ph-oxg">${headOf(p, e, s)}${s.parts.map((x) => cellOf(x, dash)).join("")}<div class="osep"></div>${otherShown(
    e,
  )
    .map((x) => cellOf(x, dash))
    .join("")}</div>`;
}

/** The shade of an opponent effect (Adam 3:32 PM 12-10): green when the defense is weak on the stat (the factor raises his stat), red when strong, by size (tenths of a percent: under 0.3% neutral, then light, medium, strong); no figure is neutral. */
export function shade(t) {
  if (typeof t !== "number" || Math.abs(t) < 3) return "ox-n";
  const a = Math.abs(t);
  return `${t > 0 ? "ox-g" : "ox-r"}${a < 10 ? 1 : a < 25 ? 2 : 3}`;
}

/** The opponent's net, pace's and usage's effect on his DK/min as tenths of a percent, null for a step not in his build or without a figure (the card's DK/min summary line); null with no build. */
export function stepPcts(p) {
  const e = effectsOf(p);
  if (!e) return null;
  const s = oppShown(e),
    by = Object.fromEntries(otherShown(e).map((x) => [x.key, x])),
    t = (x) => (x && x.state === "on" ? x.t : null);
  return { opp: s.any ? s.t : null, pace: t(by.pace), usage: t(by.usage) };
}

/** One chip of the card's per-stat line: the stat and its signed percent on his DK/min, shaded; "n/a" (not in build) or "—" (no figure) stay neutral, with the reason on hover. */
const chipOf = (x) => {
  const tip = esc(
    x.state === "on"
      ? `${x.label}: ${x.why ?? ""}${factorWord(x)} ${x.k >= 0 ? "+" : "-"}${Math.abs(x.k / 1000).toFixed(3)} DK/min`.replace(
          "  ",
          " ",
        )
      : x.why,
  );
  const word = x.state === "off" ? "n/a" : x.state === "on" && x.t !== null ? pctText(x.t) : "—";
  return `<span class="oxk ${x.state === "on" ? shade(x.t) : "ox-n"}" title="${tip}"><i>${esc(x.label)}</i> ${word}</span>`;
};
/** The card's line under the Opponent row: every stat's own effect as a chip (the strip's seven parts); "" with no build. */
export function oppChipsHtml(p) {
  const e = effectsOf(p);
  return e ? `<div class="oxc">${oppShown(e).parts.map(chipOf).join("")}</div>` : "";
}

/** The one usage row's label (Adam 3:49 PM 12-10): "Usage 20.1% → 20.6% · 6 out (Cunningham, Duren +4)": his season USG% (usg, p.usage), tonight's (season x the step's team factor), then who is out (last names, the first two,
 *  the rest counted). With no season USG% the factor alone: "Usage x1.027". Pure. */
export function usageLabel(x, usg = null, big = null) {
  if (x.state !== "on") return "Usage";
  const { fig, who } = usageParts(x, usg, big);
  return ["Usage" + (fig ? ` ${fig}` : ""), who].filter(Boolean).join(" · ");
}
/** Which outs get named (Adam 6:41 PM 12-10: men who mean nothing to the team crowded the figures): only a MAJOR or KEY out man (console-impact.js outImpact tier 1-2). The row carries the outs' names and
 *  ids only, no impact figures, so the stand-in is the out man's board row: usual minutes (else tonight's) of 20 or more; a man with no board row to look at is not named and stays in the "+N" count (G62).
 *  Found by his id (minutes/board.js), as our chart may spell him another way than the board; by name only where he has none. */
export const BIG_OUT_MIN = 20;
/** A man out whose usual is under this is outside the rotation: not counted either (Adam 1:36 and 1:38 PM 12-30, Devin Carter: bench men may show, men outside the rotation need not). */
export const ROTATION_OUT_MIN = 8;
export function bigOutOf(rows) {
  const by = new Map((rows ?? []).filter((r) => r?.name).map((r) => [String(r.name).trim().toLowerCase(), r])),
    byId = new Map((rows ?? []).filter((r) => r?.dk_id != null).map((r) => [String(r.dk_id), r]));
  const rowOf = (name, id) => byId.get(String(id)) ?? by.get(String(name).trim().toLowerCase());
  const usual = (name, id) => {
    const r = rowOf(name, id);
    return typeof r?.min_usual === "number" ? r.min_usual : r?.minutes;
  };
  const big = (name, id = null) => {
    const m = usual(name, id);
    // a star out a while is in his teammates' own numbers by then, so he is counted and no longer named (Adam 1:39 PM 12-30, Cunningham): the Injuries page's own line, inj-model.js
    return typeof m === "number" && m >= BIG_OUT_MIN && !(rowOf(name, id)?.absence?.games_missed > NEW_OUT_GAMES);
  };
  // a man with no board row to look at stays in the count
  big.counts = (name, id = null) => !(usual(name, id) < ROTATION_OUT_MIN);
  big.usual = usual;
  // loud on the card: only the star out, a man who usually starts and plays 20 minutes or more, however long he has been out; every other man out is in the normal face (Adam 2:37 and 2:41 PM 12-31: Jalen Johnson loud, Aaron Wiggins and Jock Landale normal)
  // what he is when he plays, never how long he has been out: he started most of the games he played this season (the row's games_seen); a man with no games counted falls back on the board's usual role (3:28 PM 12-31, Holmgren and Williams 30 games out)
  const starts = (r) =>
    r?.games_seen?.season > 0 ? r.games_seen.starts / r.games_seen.season >= 0.5 : r?.role_usual === "starter";
  big.star = (name, id = null) => starts(rowOf(name, id)) && usual(name, id) >= BIG_OUT_MIN;
  return big;
}
/** The usage row's parts: { fig: "14.8% → 14.7%" (or "x1.027", or ""), who: "3 out" | "6 out: Cunningham +5" | "nobody out" | "" }. Names only for the outs big(name, id) says matter, at most 3; big.counts leaves men
 *  outside the rotation out of the count. */
export function usageParts(x, usg = null, big = null) {
  const fig =
    typeof usg === "number" && typeof x.factor === "number"
      ? `${usg.toFixed(1)}% → ${(usg * x.factor).toFixed(1)}%`
      : typeof x.factor === "number"
        ? `x${x.factor.toFixed(3)}`
        : "";
  const all = (x.outs ?? []).map((n, i) => [n, x.outIds?.[i]]),
    outs = big?.counts ? all.filter(([n, id]) => big.counts(n, id)) : all,
    last = (n) => String(n).trim().split(/\s+/).slice(1).join(" ") || String(n);
  const named = big
      ? outs
          .filter(([n, id]) => big(n, id))
          .slice(0, 3)
          .map(([n]) => n)
      : [],
    rest = outs.length - named.length;
  // Every rotation man out by his full name for the card: the loud ones (big) first, then the rest, each group by usual minutes, most first (Adam 2:37 PM 12-31).
  const mins = ([n, id]) => (typeof big?.usual?.(n, id) === "number" ? big.usual(n, id) : -1),
    list = outs
      .map((o) => ({ name: String(o[0]), loud: Boolean(big?.star?.(o[0], o[1])), min: mins(o) }))
      .sort((a, b) => b.loud - a.loud || b.min - a.min);
  return {
    fig,
    named: named.map(last),
    rest,
    list,
    who: !Array.isArray(x.outs)
      ? ""
      : !outs.length
        ? all.length
          ? "" // only men outside the rotation
          : "nobody out"
        : `${outs.length} out${named.length ? `: ${named.map(last).join(", ")}${rest ? ` +${rest}` : ""}` : ""}`,
  };
}
/** The same as html for the card: the two figures bold and bright; under them "OUT:" and every rotation man out by his full name, the starters and key men newly out first and loud, the rest after them in the
 *  normal face, at most OUT_SHOWN names and then a count (Adam 2:37 PM 12-31). */
export const OUT_SHOWN = 6;
export function usageLabelHtml(x, usg = null, big = null) {
  if (x.state !== "on") return "Usage";
  const { fig, who, list } = usageParts(x, usg, big);
  const shown = list.slice(0, OUT_SHOWN),
    more = list.length - shown.length,
    names = shown.map((m) => (m.loud ? `<b class="cfkey">${esc(m.name)}</b>` : esc(m.name))).join(", ");
  const out = shown.length
    ? `<span class="cfout">OUT: ${names}${more ? ` +${more}` : ""}</span>`
    : who
      ? `<span class="cfout">${esc(who)}</span>`
      : "";
  return `Usage${fig ? ` <b class="cfug">${esc(fig)}</b>` : ""}${out}`;
}

/** What his base rate holds besides this season, from the row's our_rate (minutes/board.js rateFacts): "college" (a rookie's college start), "season" (no past season and no college start: this season alone), else "past". Pure. */
export function baseKind(o) {
  if (o?.college === true) return "college";
  return Array.isArray(o?.prior_seasons) && o.prior_seasons.length === 0 ? "season" : "past";
}
/** The first build row's words per baseKind. */
export const BASE_WORDS = Object.freeze({
  past: {
    label: "Past seasons + DD bonus",
    note: "this season's DK/min blended with his past seasons', his double-double bonus added, against this season's alone",
    why: "his past seasons and double-double bonus against this season's DK/min alone",
  },
  college: {
    label: "College start + DD bonus",
    note: "this season's DK/min blended with his college start (fading out over his first NBA minutes), his double-double bonus added, against this season's alone",
    why: "his college start and double-double bonus against this season's DK/min alone",
  },
  season: {
    label: "DD bonus",
    note: "this season's DK/min with his double-double bonus added, against this season's alone",
    why: "his double-double bonus on this season's DK/min",
  },
});

/** The card's DK/min build rows (card-figures.js): past seasons and the double-double bonus (his base with the bonus, against the card's Season row), opponent net with its factor list as a note, pace, usage boost, the third-year step, then the sum. */
export function buildRows(p, dash, big = null) {
  const e = effectsOf(p);
  if (!e) return [{ label: "DK/min build", ours: dash(noEffects(p)) }];
  const s = oppShown(e),
    other = otherShown(e),
    by = Object.fromEntries(other.map((x) => [x.key, x]));
  const factors = s.parts
    .map(
      (x) =>
        `${x.label.toLowerCase()} ${x.state === "on" ? `x${x.factor.toFixed(3)}` : x.state === "off" ? "not in build" : "missing"}`,
    )
    .join(" · ");
  const fig = (x) => `${x.state === "on" ? `<small class="cfk">${dkText(x.k)}</small> ` : ""}${stepFig(x, dash)}`;
  const net =
    s.t === null
      ? dash("no DK/min before tonight's game to size it")
      : `<small class="cfk">${dkText(s.k)}</small> <span class="oxn ${shade(s.t)}">${pctText(s.t)}</span>`;
  const sum =
    thou(e.season) +
    (by.usage?.k ?? 0) +
    s.k +
    (by.pace?.k ?? 0) +
    (by.adjust?.k ?? 0) +
    (by.bonus?.state === "on" ? by.bonus.k : 0);
  // No Base rate row; the build starts from the card's Season row and its first step is Past seasons + DD bonus (named for what it is, question M-40, Adam 12-19; it was Recent form): his model base with the double-double bonus minus Season, the bonus in no row
  // of its own (Adam 5:20 PM 12-14). Season missing: that row's base figure itself is the starting line, with a dash note.
  const base = thou(e.season) + (by.bonus?.state === "on" ? by.bonus.k : 0),
    hasSeason = typeof p.dk_per_min === "number" && Number.isFinite(p.dk_per_min),
    rk = hasSeason ? base - thou(p.dk_per_min) : 0;
  // Named for what his base holds (Adam 4:40 PM 12-26): past seasons, a rookie's college start in his first NBA minutes, or neither (this season alone)
  const kind = baseKind(p.our_rate),
    { label, note, why } = BASE_WORDS[kind];
  const recent = {
    key: "base",
    label,
    note,
    ours: hasSeason
      ? `${(base / 1000).toFixed(3)} ${fig({ state: "on", factor: null, k: rk, t: tenths(rk / 1000, p.dk_per_min), why })}`
      : `${(base / 1000).toFixed(3)} ${dash("no season DK/min to compare with, so his base rate is the starting line")}`,
  };
  return [
    recent,
    { label: `Opponent${p.opponent ? ` (${p.opponent})` : ""}, net`, note: `factors: ${factors}`, ours: net },
    ...["pace", "usage", "adjust"]
      .filter((k) => by[k])
      .map((k) => ({
        key: k,
        label: k === "usage" ? usageLabel(by[k], p.usage, big) : { pace: "Pace", adjust: "Third-year step" }[k],
        labelHtml: k === "usage" ? usageLabelHtml(by[k], p.usage, big) : "",
        note:
          k === "usage"
            ? `${by[k].why}${typeof p.usage === "number" ? "" : `; no season USG% to show: ${p.usage_note ?? "no usage rate from the server"}`}`
            : "",
        ours: fig(by[k]),
      })),
    {
      label: "= Our DK/min",
      note: "the steps above added up, as shown",
      ours: `<b>${(sum / 1000).toFixed(3)}</b>`,
      cls: "csum",
    },
  ];
}

// The rows whose breakdown is open: a per-page view choice, kept while the page is up (a redraw keeps it).
const OPEN = new Set();
export const oppOpen = (id) => OPEN.has(String(id));
/** Opens or shuts his breakdown; returns whether it is open now. */
export function toggleOpp(id) {
  const k = String(id);
  if (OPEN.has(k)) {
    OPEN.delete(k);
    return false;
  }
  OPEN.add(k);
  return true;
}
