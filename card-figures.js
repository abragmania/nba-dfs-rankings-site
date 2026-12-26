// The player card's figures (Adam 1:11 PM 12-20: "look up and see my vs twoguns mins and other stuff"): one small table, his row over TwoGun's over the difference, for minutes, DK per minute, projection,
// value and ownership, which stays in sight while the card scrolls; then the exposure line (Comb%, the Min % and Max % boxes of row-limits.js, opened by cell-editor.js); then DK per minute, the one collapsible
// section, ours, ending in Tonight's two rows, ours over TwoGun's, each against his season in percent, with the gap beside them (Adam 11:50 AM 12-24). The long explanations are hover titles. The Opponent row is followed by one cell per stat (opp-view.js oppChipsHtml), green when the defense is weak on it and
// red when strong. DOM-free strings, tested in node; a missing figure is the board's dash with its reason, never zero and never another man's (RULES R1, G62).
import { esc, wholeText, figSourceWord } from "./board-util.js?v=82188ec268ff";
import { minGapOf, gapTitle, dkTonight, noTonight } from "./player-table.js?v=82188ec268ff";
import { tgMin } from "./lineup-proposals.js?v=82188ec268ff";
import { isNum, valuePer1k, outFor, doubtfulNow } from "./figures.js?v=82188ec268ff";
import { buildRows, bigOutOf, effectsOf, oppChipsHtml, dkText, stepPcts, shade, pctText } from "./opp-view.js?v=82188ec268ff";
import { limitBoxHtml } from "./row-limits.js?v=82188ec268ff";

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

/** An Out man's missing figure is said in these words, never a dash: TwoGun gives him none and he has no usage tonight. */
const OUT_WORDS = '<span class="cf-out">out tonight</span>';
const outTonight = (p) => outFor(p, { engine: true }) && !doubtfulNow(p);

/** Whether the DK per minute section is open (Adam 4:02 PM 12-10): open by default; his choice is kept in the browser's localStorage across cards and reloads. */
export const SEC_DEFAULT = Object.freeze({ rate: true });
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

/** The collapsible section: its summary line (accent bar, name, the key figures when shut), then its rows. */
const section = (key, name, figs, rows, open) =>
  `<details class="cfd" data-sec="${key}"${open ? " open" : ""}><summary><i class="cfbar"></i><span class="cfl">${esc(name)}</span><span class="cfs">${figs}</span></summary><table class="cf-tbl"><tbody>${rows.join("")}</tbody></table></details>`;
/** A summary figure: label and bold value (value is html). */
const fg = (label, v, cls = "") =>
  `<span class="cff${cls ? ` ${cls}` : ""}">${label ? `<i>${label}</i> ` : ""}<b>${v}</b></span>`;
/** One figure row: label (its explanation is the hover title, never a line under it) and our figure (html, already escaped or the dash). mark: html after the label (the season figure's sample tag). */
const row = ({ label, labelHtml = "", note = "", mark = "", ours, cls = "" }) =>
  `<tr${cls ? ` class="${cls}"` : ""}><td${note ? ` title="${esc(note)}"` : ""}>${labelHtml || esc(label)}${mark}</td><td>${ours}</td></tr>`;

/** Tonight (Adam 11:50 AM 12-24): ours over TwoGun's, each against his season DK/min in percent, and the gap between the two beside them. The gap is ours minus TwoGun's, as the Diff row of the table above, taken from the figures as shown. ours and tg: { value, why }. */
function tonightHtml({ name, note, ours, tg, season, seasonWhy, dash, out }) {
  const sign = (n) => (n > 0 ? "up" : n < 0 ? "dn" : "dim");
  const vs = (f) => {
    if (f.value === null) return dash(f.why);
    if (!(season > 0)) return dash(seasonWhy);
    const t = Math.round(((f.value - season) / season) * 1000);
    return `<span class="${sign(t)}">${pctText(t)}</span>`;
  };
  const line = (cls, label, f) => {
    const gone = out && f.value === null;
    return `<span class="tn-n ${cls}">${label}</span><span class="tn-s">${gone ? "" : vs(f)}</span><b class="tn-v ${cls}">${gone ? OUT_WORDS : f.value === null ? dash(f.why) : f.value.toFixed(3)}</b>`;
  };
  let gap = ""; // with either figure missing there is no gap to show, so no box
  if (ours.value !== null && tg.value !== null) {
    const k = Math.round(Number(ours.value.toFixed(3)) * 1000) - Math.round(Number(tg.value.toFixed(3)) * 1000);
    const [cls, said] = k > 0 ? ["us", `${name} higher`] : k < 0 ? ["tg", "TwoGun higher"] : ["even", "Even"];
    const share = ours.value > 0 ? `<span>${pctText(Math.round(k / ours.value))}</span>` : "";
    gap = `<div class="tn-gap ${cls}" title="${name} minus TwoGun"><span>${said}</span><b>${dkText(k)}</b>${share}</div>`;
  }
  return (
    `<tr class="tn"><td colspan="2"><div class="tn-grid"><span class="tn-h tn-n"${note ? ` title="${esc(note)}"` : ""}>Tonight</span><span></span><span class="tn-h" title="against his season DK/min">vs season</span><span class="tn-h">DK/min</span>` +
    // "Ours" here is the rates above added up, three places; the table's Ours row is the board's figure to two, so the two are labelled apart (rules repo 1:01 AM 12-26)
    `${line("us", name === "Ours" ? "Ours, from his rates" : name, ours)}${line("tg", "TwoGun", tg)}${gap}</div></td></tr>`
  );
}

/**
 * The board's own DK/min, projection and value for one man, as the Player list and the card's Ours row show them: the one place the card's You get block reads them too, so the two never disagree
 * (the Console's scenario works a started team's DK/min again from its own usage shares, while the board keeps them as they stood at tip). Missing figures are null. Pure.
 */
export function boardFigures(p) {
  const proj = isNum(p?.projection) ? p.projection : null;
  return {
    rate: p ? dkTonight(p) : null,
    proj,
    value: isNum(p?.value) ? p.value : valuePer1k(proj, p?.salary),
  };
}

/** The table at the top: the board's row (Yours, Ours or TwoGun, whose figure it is) over TwoGun's over the difference, five figures wide. */
function versusHtml(p, num, whose, rate) {
  const own = boardFigures(p);
  const b = p.ours ?? {},
    how = [
      b.basis ? `basis: ${b.basis}` : "",
      b.tier ? `tier ${b.tier}` : "",
      isNum(b.ceiling) ? `cap ${wholeText(b.ceiling)}` : "",
    ]
      .filter(Boolean)
      .join(", ");
  const gap = minGapOf(p),
    f1 = (v) => v.toFixed(1),
    f2 = (v) => v.toFixed(2),
    fx = (v) => `${v.toFixed(2)}x`,
    pc = (v) => `${v.toFixed(1)}%`;
  const cols = [
    {
      h: "Min",
      tip: how ? `Minutes tonight (${how})` : "Minutes tonight",
      a: p.minutes,
      b: tgMin(p),
      f: wholeText,
      no: "no projected minutes in this pull",
      noTg: "no TwoGun minutes in this pull",
    },
    {
      h: "DK/min",
      tip: "Projection ÷ minutes",
      a: own.rate ?? rate.total,
      b: rate.tgv,
      f: f2,
      no: noTonight(p),
      noTg: tgRate(p).why,
    },
    {
      h: "Proj",
      tip: "Projection",
      a: own.proj,
      b: tgProj(p),
      f: f1,
      no: p.proj_note ?? "no projection in this pull",
      noTg: "no TwoGun projection in this pull",
    },
    {
      h: "Value",
      tip: "Projection per $1,000 of salary",
      a: own.value,
      b: valuePer1k(tgProj(p), p.salary),
      f: fx,
      no: "no projection or salary, so no value",
      noTg: "no TwoGun projection or no salary, so no TwoGun value",
    },
    {
      h: "AB%",
      tip: "Ownership: our AB% against TwoGun's one figure (TG%)",
      a: p.solo_own,
      b: p.tg_own,
      f: pc,
      no: p.solo_own_note ?? "no AB% for him",
      noTg: "no TwoGun ownership for him",
    },
  ];
  // The difference is of the figures as shown, so the three rows always add up to the eye.
  const diff = (c) => {
    if (!isNum(c.a) || !isNum(c.b)) return "";
    const d = parseFloat(c.f(c.a)) - parseFloat(c.f(c.b)),
      t = c.f(Math.abs(d)),
      zero = !(parseFloat(t) > 0);
    return `<span class="${zero ? "dim" : d > 0 ? "up" : "dn"}">${zero ? "0" : `${d > 0 ? "+" : "−"}${t}`}</span>`;
  };
  const line = (cls, name, cell) =>
    `<tr class="${cls}"><th>${esc(name)}</th>${cols.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`;
  const warn = gap ? ` <i class="gapw" title="${esc(gapTitle(gap))}">⚠</i>` : "";
  const out = outTonight(p);
  const tgRow =
    out && !cols.some((c) => isNum(c.b))
      ? `<tr class="tg"><th>TwoGun</th><td colspan="${cols.length}">${OUT_WORDS}</td></tr>`
      : line("tg", "TwoGun", (c) => (out && !isNum(c.b) ? "" : num(c.b, c.f, c.noTg)));
  return (
    `<table class="cvs"><thead><tr><th></th>${cols.map((c) => `<th title="${esc(c.tip)}">${c.h}</th>`).join("")}</tr></thead><tbody>` +
    `${line("me", whose || "Ours", (c) => num(c.a, c.f, c.no))}${tgRow}${line("df", "Diff", (c) => diff(c) + (c.h === "Min" ? warn : ""))}</tbody></table>`
  );
}

/** The DK per minute section: the season's, the build (base rate, opponent net with its stat chips, pace, usage with who is out, ...) and tonight's total (ours: the board's projection over its minutes, or the build's sum; TwoGun's: his projection over his minutes). */
function rateRows(p, num, off, dash, big, whose) {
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
      labelHtml: 'Season <small class="cf-nob">before double-double bonuses</small>', // the Seasons table's figure counts them
      cls: "ckey",
      mark: isNum(p.dk_per_min) ? tag : "",
      ours: num(p.dk_per_min, (v) => v.toFixed(3), p.dk_per_min_note ?? "no DK points per minute from the server"),
    }),
  ];
  const out = outTonight(p);
  for (const step of steps) {
    const r = out && step.key === "usage" && e.usage.state !== "on" ? { ...step, ours: OUT_WORDS } : step;
    rows.push(row({ ...r, cls: /^Past seasons/.test(r.label) ? "ckey" : (r.cls ?? "") }));
    if (/^Opponent/.test(r.label)) rows.push(`<tr class="cfx"><td colspan="2">${oppChipsHtml(p)}</td></tr>`);
  }
  const note = `Tonight's DK/min: his projection ÷ his minutes${dd === null ? "" : `; the rows above add up to it (the double-double bonus ${dd} is inside Past seasons + DD bonus)`}; TwoGun's is his projection ÷ his minutes`;
  const ours = typed && Number.isFinite(sumNum) ? sumNum : (ton ?? (Number.isFinite(sumNum) ? sumNum : null));
  rows.push(
    tonightHtml({
      // the first row is our own build's figure when he typed one; otherwise whose figure the board shows
      name: typed && Number.isFinite(sumNum) ? "Ours" : whose || "Ours",
      note,
      ours: { value: ours, why: off ?? noTonight(p) },
      tg,
      season: p.dk_per_min,
      seasonWhy: p.dk_per_min_note ?? "no season DK/min to set it against",
      dash,
      out,
    }),
  );
  return { rows, total: ours, tgv: tg.value };
}

/** The shut section's line (Adam 4:02 PM 12-10): its key figures, a missing one the board's dash with its reason, the step effects shaded like the stat cells. */
function rateSummary(p, dash, rate) {
  const s = stepPcts(p),
    none = "no DK/min build of ours for him";
  const eff = (label, t, why) =>
    t === null || t === undefined ? fg(label, dash(why)) : fg(label, pctText(t), `oxn ${shade(t)}`);
  return [
    fg("", rate.total === null ? dash("no DK/min tonight") : rate.total.toFixed(3)),
    eff("opp", s?.opp, none),
    eff("pace", s?.pace, s ? "pace is not in this build of his rate" : none),
    outTonight(p) && !isNum(s?.usage)
      ? fg("usage", OUT_WORDS)
      : eff("usage", s?.usage, s ? "no usage step in this build of his rate" : none),
  ];
}

/** The line under the table: Comb%, then the Min % and Max % boxes (this mode's; none for a man off the slate's pool). */
function exposureHtml(p, num, limits) {
  const boxes =
    p.dk_id == null
      ? num(null, String, "he is on the Out list, not in this slate's player pool")
      : `<span class="cflim">${limitBoxHtml("min", p.dk_id, limits)}<i>/</i>${limitBoxHtml("max", p.dk_id, limits)}</span>`;
  return `<div class="cexp"><span>Comb% <b>${num(p.proj_own, (v) => `${v.toFixed(1)}%`, "no projected ownership in this pull")}</b></span><span title="share of this mode's lineups; click a box to type a percent">Min / Max exposure ${boxes}</span></div>`;
}

/** The card's figures: the table, the exposure line and the DK per minute section. ctx: { dash(title), limits (dk_id -> { min, max }: the mode in force, row-limits.js), open ({ rate }: default SEC_DEFAULT) }. */
export function cardFiguresHtml(p, { dash, limits = {}, open = SEC_DEFAULT, mates = null }) {
  const off = p.dk_id == null ? "he is on the Out list, not in this slate's player pool" : null;
  const num = (v, f, why) => (isNum(v) ? f(v) : dash(off ?? why));
  const whose =
    (isNum(p.projection) && figSourceWord(p, "proj")) || (isNum(p.minutes) && figSourceWord(p, "min")) || "";
  const rate = rateRows(p, num, off, dash, bigOutOf(mates), whose),
    o = { ...SEC_DEFAULT, ...open };
  return (
    `<div class="cvsb">${versusHtml(p, num, whose, rate)}</div>${exposureHtml(p, num, limits)}` +
    `<div class="psec cfig">${section("rate", "DK per minute", rateSummary(p, dash, rate).join(`<span class="cfdot">·</span>`), rate.rows, o.rate)}</div>`
  );
}
