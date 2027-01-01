// The player table's header and rows (optimizer standard A1, A17), drawn from the column keys columns.js gives, in that order.
// Every figure is read from the slate file as given (Usual and Chg from the slate route's min_usual, the board row's usual minutes); a
// missing one is the board's dash with a title, never zero (RULES R1).
// Pure strings, tested in node; board.js owns the state and the events.
import {
  esc,
  money,
  logo,
  ICON,
  statusBadge,
  restDot,
  figSourceWord,
  hisProj,
  hisMin,
  boardTyped,
  tipMs,
} from "./board-util.js?v=5f3ba2dfd3df";
import { bumpControlHtml, bumpFigureHtml } from "./bump-control.js?v=5f3ba2dfd3df";
import { rowPin } from "./lateswap-panel.js?v=5f3ba2dfd3df";
import { oppCellInner, paceCellInner, oppStripHtml, oppSort, paceSort } from "./opp-view.js?v=5f3ba2dfd3df";
import { tonightRate, isNum, projAside, doubtfulNow, outFor, valuePer1k } from "./figures.js?v=5f3ba2dfd3df";
import { starterChipHtml, undoChipHtml } from "./board-marks.js?v=5f3ba2dfd3df";
import { adjText, adjShown } from "./console-engine.js?v=5f3ba2dfd3df";
import { stepHtml, wholeChange, wholeText } from "./min-step.js?v=5f3ba2dfd3df";
import { tgMin } from "./lineup-proposals.js?v=5f3ba2dfd3df";
import { BACK_MISSED, BACK_PLAYED, FEW_GAMES, FEW_ROLE_GAMES, smallSampleOf } from "./small-sample.js?v=5f3ba2dfd3df";
import { noCellHtml, noTagHtml } from "./no-picks.js?v=5f3ba2dfd3df";

/**
 * The Value column's scale for tonight (Adam 5:27 PM 12-10: a smooth scale relative to the night, no top-N buckets). Pure; computed once per render over the whole slate.
 * For each man playing (not Out) with a value: t = (his value - tonight's median) / (tonight's best - the median), clamped 0..1 and eased (t^3) so only the night's standouts light up.
 * Returns Map(dk_id -> t) with .median and .best on it (null when no man has a value). Out men and men with no value are not in the map.
 */
export function valueScale(players, read = (p) => p.value) {
  const vals = [],
    ids = [];
  for (const p of players ?? []) {
    const v = p ? read(p) : null;
    if (!isNum(v) || outFor(p, { engine: true })) continue;
    vals.push(v);
    ids.push([p.dk_id, v]);
  }
  const m = new Map();
  m.median = m.best = null;
  if (!vals.length) return m;
  const s = vals.slice().sort((a, b) => a - b),
    h = s.length >> 1;
  const median = s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2,
    best = s[s.length - 1];
  m.median = median;
  m.best = best;
  for (const [id, v] of ids)
    m.set(id, best > median ? Math.min(1, Math.max(0, (v - median) / (best - median))) ** 3 : 0); // eased harder (Adam 5:43 PM 12-10: everyone looked enhanced; only the night's real standouts should)
  return m;
}

/** A man's floor per $1,000 of salary; null with no floor or no salary (never a stand-in): the Floor val column, its scale and its sort. */
export const floorValue = (p) =>
  isNum(p?.floor) && isNum(p?.salary) && p.salary > 0 ? p.floor / (p.salary / 1000) : null;

/** A Value figure's look from the scale: the class, the CSS variable on the cell (--vt, 0..1, board-cells.css blends green by it) and the hover; empty for a man not on the scale.
 *  `read` and `word` name the figure the scale was made from (Val reads p.value, Floor val reads floorValue). */
export function valueLook(scale, p, read = (q) => q.value, word = "value") {
  const t = scale?.get(p.dk_id);
  if (t == null) return { cls: "", style: "", tip: "" };
  return {
    cls: t > 0.5 ? " vhi" : "",
    style: ` style="--vt:${t.toFixed(3)}"`,
    tip: `${word} ${read(p).toFixed(2)}, tonight's median ${scale.median.toFixed(2)}, best ${scale.best.toFixed(2)}`,
  };
}

export const FIG_COLS = {
  // His DraftKings positions as the slate file gives them (PG, SF/PF, C), a column of its own left of Salary (Adam 2:29 PM 11-18).
  pos: { key: "pos", label: "Pos", cls: "posc", title: "no position in this slate file", head: "DraftKings position" },
  salary: {
    key: "salary",
    label: "Salary",
    cls: "num sal",
    title: "no salary in this slate file",
    head: "DraftKings salary",
  },
  minutes: {
    key: "minutes",
    label: "Min",
    cls: "num",
    title: "no minutes in this pull",
    head: "Minutes: tonight's minutes on this board, the average of Min 1 and Min 2 (click a figure to type your own)",
  },
  // Min 1 and Min 2: the two minutes models, each alone and read-only, that Min is the average of (minutes-blend.js). Min 1 is the plan's own main_minutes (minutes/board.js puts it on ours); Min 2 the server's
  // new_min and new_min_note (minutes2/board-figure.js), a field no calculation reads: its half of Min comes through the plan
  main_min: {
    key: "main_min",
    label: "Min 1",
    cls: "num minone",
    title: "no figure from the main minutes model",
    head: "Min 1: our main minutes model alone. Min is the average of Min 1 and Min 2, then your own changes",
  },
  new_min: {
    key: "new_min",
    label: "Min 2",
    cls: "num minone",
    title: "no figure from the second minutes model",
    head: "Min 2: the second minutes model alone. Min is the average of Min 1 and Min 2, then your own changes",
  },
  // This season's figures from Basketball-Reference, attached by the server (usage/board_figures.js); each player's
  // *_note says why a figure is missing, and *_tag marks last season's figure ("LY") or a 1-2 game sample ("1g", "2g").
  dk_per_min: {
    key: "dk_per_min",
    label: "DK/min",
    cls: "num fig",
    title: "no DK points per minute from the server",
    head: "DK/min, season: average DraftKings points per minute, which doesn't change with tonight's news: +3 per triple-double; the +1.5 double-double bonus is left out (Basketball-Reference season totals carry no double-double count). 2026-27 regular season",
  },
  dk_tonight: {
    key: "dk_tonight",
    label: "DK/min",
    cls: "num ton",
    head: "DK/min, tonight: expected DraftKings points per minute: Proj divided by Min as the board shows them, so it follows minutes set in the console and typed numbers. The arrow compares tonight with the season figure; the small signed number is the move since the last pull",
  },
  // Cons (Adam 3:34 and 3:36 PM 12-17): how much his minutes swing, a reference nothing else reads; the server's min_swing and its words (minutes/minutes-swing-read.js)
  min_swing: {
    key: "min_swing",
    label: "Cons",
    cls: "num mswing",
    title: "no figure for his minutes' consistency",
    head: "Cons: how consistent his minutes are, out of 100; higher is steadier. 90 means he usually lands within 10% of his usual minutes. Green 88 or more, red under 78",
    firstDir: 1, // steadiest first
  },
  // Opp and Pace (Adam 3:21 PM 12-09, direction A): each one's effect on his DK/min of ours tonight, a signed percent of his DK/min before the game (opp-view.js); Opp opens the breakdown under the row
  opp: {
    key: "opp",
    label: "Opp",
    cls: "num opp",
    head: "Opp: the net effect of tonight's opponent on his DK/min (scoring defense, 3PA, FTA, rebounds, assists, steals, blocks), as a percent of his DK/min before the game. Click a figure for each factor",
  },
  pace: {
    key: "pace",
    label: "Pace",
    cls: "num pace",
    head: "Pace: the game's pace effect on his DK/min, as a percent of his DK/min before the game; off when its setting is off",
  },
  projection: {
    key: "projection",
    label: "Proj",
    cls: "num proj",
    title: "no projection in this pull",
    head: "Projected DraftKings points tonight. Min and DK/min are the boxes you type in; the thumbs raise and lower this figure",
  },
  value: {
    key: "value",
    label: "Val",
    cls: "num val",
    title: "no value in this pull",
    head: "Val: projected points per $1,000 of salary",
  },
  // Floor and its value (Adam 12:27 to 12:44 PM 12-18): the floor is the server's p.floor with its plain sentence p.floor_why on hover; the value is that floor per $1,000 of salary, on its own night's scale
  floor: {
    key: "floor",
    label: "Floor",
    cls: "num floor",
    title: "no floor for him in this pull",
    head: "Floor: what he is projected to score on a bad night. Hover a figure for why",
  },
  floor_value: {
    key: "floor_value",
    label: "Val",
    cls: "num fval",
    title: "no floor value: he has no floor or no salary",
    head: "Val (Floor): his floor per $1,000 of salary",
  },
  // Adam 2:23 PM 12-02 ("let's use AB-Own% and put Twogun next to it"): Own % is AB-Own% (server/ownership/live.js asMainOwn), his typed number first; the optimizer reads it.
  // Adam 1:23-1:38 PM 12-05 (item 1): the three ownership columns are Comb% (combined: AB-Own%), AB% (Adam's own: AB-Own-Solo%) and TG% (TwoGun's); labels only, keys unchanged
  proj_own: {
    key: "proj_own",
    label: "Comb%",
    cls: "num own",
    title: "no projected ownership in this pull",
    head: "Comb%: the plain average of AB% and TG%, blank for a man missing either. The optimizer's ownership rules and totals read it (click a figure to type your own)",
  },
  // Adam 1:10 PM 12-03 ("AB-Own-Solo% is without [TwoGun]"): our model alone on our own projection and the game lines, read-only; the optimizer keeps reading Comb%
  solo_own: {
    key: "solo_own",
    label: "AB%",
    cls: "num own alt",
    title: "no AB% for him",
    head: "AB%: our projected ownership from our model alone, with nothing of TwoGun's (our projection, the game lines, his past, his teammates Out), fitted to what real lineups hold. Read-only; the optimizer reads Comb%",
  },
  // Adam 2:10 PM 12-10 ("show twogun ownership % next to AB%"): TwoGun's own figure, read-only, right after AB%
  tg_own: {
    key: "tg_own",
    label: "TG%",
    cls: "num own alt",
    title: "no TwoGun ownership for him",
    head: "TG%: TwoGun's projected ownership, for reference. Read-only",
  },
};
/** The three groups of figure columns (Adam, 11-09): "p" tonight's projections, tinted as one band; "s" stats, what happened, quieter; "c" the controls.
 *  Sal, Star and Player belong to none. A column that opens a group after another group or after Sal gets the divider. */
const FAM = {
  projection: "p",
  value: "p",
  floor: "p",
  floor_value: "p",
  proj_own: "p",
  solo_own: "p",
  tg_own: "p",
  minutes: "p",
  main_min: "p",
  new_min: "p",
  dk_tonight: "p",
  min_swing: "p",
  opp: "p",
  pace: "p",
  dk_per_min: "s",
  thumbs: "c",
  lock: "c",
  no: "c",
  exclude: "c",
};
/** The runs inside the Tonight block: Proj with its Val, Floor with its Val, Min alone, DK/min with Cons, Opp with Pace (Adam 3:36 PM 12-17), and the three ownership columns (Adam 2:07 PM 12-05); the walls between them are Adam's 12:27 to 12:44 PM 12-18 mock-up.
 *  A divider stands where the run changes, so a run keeps its walls when its first column is hidden or moved. */
const RUN = {
  projection: "proj",
  value: "proj",
  floor: "floor",
  floor_value: "floor",
  minutes: "min",
  main_min: "min",
  new_min: "min",
  dk_tonight: "rate",
  min_swing: "rate",
  opp: "game",
  pace: "game",
  proj_own: "own",
  solo_own: "own",
  tg_own: "own",
};
/** Cons as a score out of 100, higher steadier: 100 less his swing in percent of his usual minutes, never under 0. The cut-offs of the colours are the lead's picks (Adam 4:18 PM 12-17: make it make sense at a glance). Pure. */
export const consScore = (swing) => Math.max(0, 100 - Math.round(swing * 100));
/** The score over a small bar that fills and colours with it; the bar starts at 50, under which nobody's minutes can be counted on. */
function consCell(swing, cls, title) {
  const s = consScore(swing);
  return `<td class="${cls}" title="${esc(`${s} out of 100. ${title}`)}"><span class="cons ${s >= 88 ? "hi" : s < 78 ? "lo" : "mid"}" style="--f:${Math.max(0, (s - 50) * 2)}%">${s}</span></td>`;
}
/** The band names over the projection and stats families. */
const BAND = { p: "Projections / Tonight", s: "Season" };
export const famOf = (k) => FAM[k] ?? "";
/** The classes a column's cell and header carry for its group: " gp"/" gs"/" gc", and " gd" where the group starts. */
export function famClass(keys, i) {
  const f = famOf(keys[i]);
  // The controls at the far left (after Star or nothing) get no divider.
  const before = i > 0 ? famOf(keys[i - 1]) : "";
  return f
    ? ` g${f}${i > 0 && ((before !== f && !(f === "c" && !before)) || RUN[keys[i]] !== RUN[keys[i - 1]]) ? " gd" : ""}`
    : "";
}
const addClass = (html, add) => (add ? html.replace(/^(<t[dh] class=")([^"]*)"/, `$1$2${add}"`) : html);
/** Which source the Min column shows, "twogun" unless the slate says otherwise. Nothing switches it yet. */
export const minSourceOf = (slate) => (slate?.min_source === "ours" ? "ours" : "twogun");
/** Minutes; Adam 11-12: flag ours vs TwoGun this far apart. */
export const GAP_WARN = 10;
/** The two figures a gap compares, each to the tenth: the one the board shows as ours (p.minutes under our engine, typed or not; min_ours in TwoGun mode and on the site) and TwoGun's own as pulled; null on a side with no number. */
function gapFigures(p) {
  const t = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
  return { ours: t(p?.proj_source === "ours" ? p.minutes : p?.min_ours), tg: t(tgMin(p)) };
}
/** Ours against TwoGun's own minutes: { ours, tg, gap, word } when both are numbers and GAP_WARN or more apart, else null (G62: a missing figure is no flag, the dash already says so). word names the ours side ("Ours", or "Yours" for a typed row). */
export function minGapOf(p) {
  const { ours, tg } = gapFigures(p);
  if (ours === null || tg === null) return null;
  const gap = Math.round(Math.abs(ours - tg) * 10) / 10;
  return gap >= GAP_WARN
    ? { ours, tg, gap, word: p.proj_source === "ours" ? figSourceWord(p, "min") || "Ours" : "Ours" }
    : null;
}
/** A man ours has too high is worth a look only at this Value or more: under it he moves no lineup (Adam 3:37 PM 12-20). */
export const CHECK_VALUE = 5;
/** His Value as the Player list shows it: the row's, else projection per $1,000; null when unknown. */
const shownValue = (p) => (isNum(p?.value) ? p.value : valuePer1k(p?.projection, p?.salary));
/**
 * The gap the Check chip and the Min cell's mark show (Adam 3:37 PM 12-20): ours GAP_WARN or more under TwoGun's (he may want him much higher), or ours that far over TwoGun's
 * with a Value of CHECK_VALUE or more (too high on a man he would use); else null. A Value that cannot be worked still shows him, so an unknown is never taken as cheap. Pure.
 */
export function checkGapOf(p) {
  const g = minGapOf(p);
  if (!g || g.ours < g.tg) return g;
  const v = shownValue(p);
  return v === null || v >= CHECK_VALUE ? g : null;
}
/** The hover for the gap mark. */
export const gapTitle = (g) =>
  `${g.word ?? "Ours"} ${wholeText(g.ours)} vs TwoGun ${wholeText(g.tg)}: a ${wholeText(g.gap)}-minute gap. Check his role before using him.`;
/** Our DK per minute this share or more over TwoGun's flags a man at CHECK_VALUE or more (Adam 3:44 PM 12-20: TwoGun's leans hard on recent games, so a gap this wide means a cold spell or a new role). */
export const RATE_GAP_SHARE = 0.2;
/** Both sides' minutes must be at least this for their DK per minute to be compared: a few minutes make a per-minute figure noise. */
const RATE_GAP_MIN_MINUTES = 12;
/** Our DK per minute against TwoGun's: { ours, tg, share } when ours is RATE_GAP_SHARE or more over at a Value of CHECK_VALUE or more, under our engine; else null. Pure. */
export function rateGapOf(p) {
  if (p?.proj_source !== "ours" || outFor(p, { engine: true })) return null;
  const ok = (proj, min) => isNum(proj) && isNum(min) && min >= RATE_GAP_MIN_MINUTES;
  if (!ok(p.projection, p.minutes) || !ok(p.tg_projection, p.tg_minutes) || p.tg_projection <= 0) return null;
  const ours = p.projection / p.minutes,
    tg = p.tg_projection / p.tg_minutes,
    share = Math.round((ours / tg - 1) * 1000) / 1000, // to the tenth of a percent, so 1.50 against 1.25 reads 20% and not 19.99...
    v = shownValue(p);
  return share >= RATE_GAP_SHARE && (v === null || v >= CHECK_VALUE) ? { ours, tg, share } : null;
}
/**
 * Why a man is worth a look (the Check chip; an alert only, nothing changed or blanked): [reason], [] with none. A minutes gap with TwoGun that matters, as checkGapOf reads it
 * (Adam 3:37 PM 12-20), and a record too thin to rest a figure on (small-sample.js, Adam 3:02 PM 12-24). No DK per minute gap lists a man, and a man with no DK/min of ours still
 * shows in the pull dropdown's Problems (noRateLine). Pure.
 */
export function checkOf(p) {
  // his own typed minutes are what is compared (Adam 5:17 PM 12-23): a man drops off once his number closes the gap and comes back if TwoGun moves away again
  // minutes only (Adam 5:22 PM 12-23): no DK per minute gap lists a man
  const g = checkGapOf(p);
  const gap = g
    ? [
        `${g.word ?? "Ours"} ${wholeText(g.ours)} vs TwoGun ${wholeText(g.tg)} minutes, a ${wholeText(g.gap)}-minute gap`,
      ]
    : [];
  return [...gap, ...smallSampleOf(p)];
}
/** His position before his game under his name: drawn only on an upright iPad with the Optimizer beside the list, where the Pos column gives its room to Comb% (ui-sweep.css); hidden elsewhere. */
const posUnder = (p) => (posText(p) ? `<span class="l2p">${esc(posText(p))} · </span>` : "");
/**
 * The line under a man's name: his game and tip (html), and for a thin record the first reason, short, every one in full on its hover and on a tap (foot-notes.js). The game stands in its own
 * span so the note can take what room the line has left without ever widening the column (board-cells.css).
 */
function underName(p, game) {
  const why = smallSampleOf(p);
  if (!why.length) return game;
  const full = `A thin record: ${why.join("; ")}. His figures are as the model makes them.`;
  return `<span>${game}</span><span>·</span><button type="button" class="smp" title="${esc(full)}">${esc(smallSampleOf(p, true)[0])}</button>`;
}
/**
 * The Check chip beside the pull chips: every man worth a look with his reason on his hover line, a click filters to them (filters.js "gap").
 * At zero it is dim and disabled with the counts (G62); with the filter on it stays live so he can turn it off.
 */
export function gapChipHtml(players, on) {
  const men = players.map((p) => ({ p, w: checkOf(p) })).filter((x) => x.w.length);
  const rule = `ours ${GAP_WARN}+ minutes under TwoGun's, or ${GAP_WARN}+ over at a Value of ${CHECK_VALUE} or more; minutes only, your typed number where you set one`;
  if (!men.length) {
    const compared = players.filter((p) => {
      const f = gapFigures(p);
      return f.ours !== null && f.tg !== null;
    }).length;
    const why = `No man to check (${rule}): ${compared} compared, ${players.length - compared} lacked a figure on one side or both.`;
    return on
      ? `<button data-chip="gap" class="chip gapchip on zero" title="${esc(`${why} Click to show everyone again`)}">⚠ Check <b>0</b></button>`
      : `<button class="chip gapchip zero" disabled title="${esc(why)}">⚠ Check <b>0</b></button>`;
  }
  const names = men.map(({ p, w }) => `${p.name}: ${w.join("; ")}`).join("\n"),
    uncounted = players.filter((p) => !p.games_seen).length,
    thin = `Also listed, a thin record: under ${FEW_GAMES} games this season or with his team, tonight's role from ${FEW_ROLE_GAMES} games or fewer, or under ${BACK_PLAYED} games since missing ${BACK_MISSED} or more${uncounted ? ` (${uncounted} men have no game count)` : ""}.`;
  return `<button data-chip="gap" class="chip gapchip${on ? " on" : ""}" title="${esc(`${men.length} player${men.length === 1 ? "" : "s"} worth a look (${rule}; nothing is changed). ${thin} ${on ? "Click to show everyone again" : "Click to show only these men"}\n${names}`)}">⚠ Check <b>${men.length}</b></button>`;
}
/** Min minus Usual, to the tenth as Min shows; null when either figure is missing (never a stand-in): the player card's Usual minutes row. */
export const minChg = (p) =>
  typeof p.minutes === "number" && typeof p.min_usual === "number"
    ? Math.round((p.minutes - p.min_usual) * 10) / 10
    : null;
/** Tonight's expected DK/min from the figures the board shows; null with either missing or on zero minutes. */
export const dkTonight = (p) => tonightRate(p.projection, p.minutes);
/** Tonight's DK/min against the season's, inside this far no arrow shows. Builder's value, not Adam's. */
export const TON_ARROW_BAND = 0.02;
/** His positions as DraftKings writes them, "PG/SG"; "" when the slate file has none. */
export const posText = (p) => (Array.isArray(p?.positions) ? p.positions.join("/") : "");
/** The figure a sort on column key reads. */
export const sortValue = (p, key) =>
  key === "pos"
    ? posText(p)
    : key === "dk_tonight"
      ? dkTonight(p)
      : key === "floor_value"
        ? floorValue(p)
        : key === "opp"
          ? oppSort(p)
          : key === "pace"
            ? paceSort(p)
            : key === "main_min"
              ? p.ours?.main_minutes
              : p[key];
/** The Proj cell's hover under our minutes engine: why his figure is missing, or ours against TwoGun's; null on TwoGun's own figures. */
export function projTitle(p) {
  if (p.proj_note) return p.proj_note;
  if (p.proj_source !== "ours") return null;
  const tg = typeof p.tg_projection === "number" ? p.tg_projection.toFixed(1) : "none";
  const rate = typeof p.ours?.rate === "number" ? p.ours.rate.toFixed(2) : "missing";
  return `Ours: ${typeof p.ours?.minutes === "number" ? wholeText(p.ours.minutes) : "—"} min x DK/min ${rate}; TwoGun ${tg}`;
}
/** Why a man has no figure tonight, for the dash's hover. */
export const noTonight = (p) =>
  typeof p.minutes !== "number"
    ? "no minutes in this pull, so no DK/min tonight"
    : p.minutes <= 0
      ? "on 0 minutes, so no DK/min tonight"
      : "no projection in this pull, so no DK/min tonight";
/** The Tonight cell: the figure, its arrow against the season's and both numbers on hover. */
function tonightCell(p, col, dash, withWhy, mark) {
  const v = dkTonight(p);
  if (v === null)
    return `<td class="${col.cls}"><span class="cu"></span>${dash(noTonight(p))}<i class="ton-arr"></i></td>`;
  const season = p.dk_per_min,
    d = typeof season === "number" ? Math.round((v - season) * 100) / 100 : null;
  const yours = hisProj(p) || p.ovr?.steps || hisMin(p) ? " · from your projection or minutes set in the console" : "";
  const title = `${d === null ? `Tonight ${v.toFixed(2)}; no season figure to compare` : `Tonight ${v.toFixed(2)}, season ${season.toFixed(2)}, ${d > 0 ? "+" : ""}${d.toFixed(2)}`}${mark ? " · your typed DK/min" : yours}. Click to type his DK/min; Proj = Min × DK/min`;
  // The arrow follows the figure in a slot of fixed width, drawn empty when there is none, so every figure in the column lines up.
  const arrow =
    d !== null && Math.abs(d) > TON_ARROW_BAND
      ? `<i class="ton-arr ${d > 0 ? "up" : "dn"}">${d > 0 ? "▲" : "▼"}</i>`
      : `<i class="ton-arr"></i>`;
  return `<td class="${col.cls}" title="${esc(withWhy(title))}"><span class="cu">${undoChipHtml(p.dk_id, "d", mark)}</span><span class="cedit${mark ? " ctyped" : ""}" data-edit="crate" data-id="${esc(p.dk_id)}">${v.toFixed(2)}</span>${arrow}</td>`;
}
/** The table's row order for sort { key, dir }: a blank figure goes last either way, ties by name. */
export function comparePlayers(a, b, { key, dir }, source = "twogun") {
  if (key === "name") return dir * a.name.localeCompare(b.name);
  const x = sortValue(a, key, source),
    y = sortValue(b, key, source);
  const blank = (v) => v == null || v === "";
  if (blank(x) && blank(y)) return a.name.localeCompare(b.name);
  if (blank(x)) return 1;
  if (blank(y)) return -1;
  return dir * (typeof x === "string" ? x.localeCompare(y) : x - y) || a.name.localeCompare(b.name);
}
/** Whether a row holds anything a board reset clears: a projection, ownership or bump typed on the board (board-util.js boardTyped). Console figures and news's keep it off. */
export const hasResettable = (p) => boardTyped(p);
/** The direction a first press on a column's header sorts: high to low, but names from A and a figure where lower is better (firstDir) from its lowest. */
export const firstDir = (key) => (key === "name" ? 1 : (FIG_COLS[key]?.firstDir ?? -1));
/** Every key the table can sort on. A remembered sort must be one of these (view-memory.js). */
export const SORT_KEYS = ["name", ...Object.keys(FIG_COLS)];
const CTL_HEAD = { star: "Star", lock: "Lock", no: "NO: builds in this mode leave him out", exclude: "Exclude" };

/** The header row. sort: { key, dir }; headTitle(col) is a season-figure column's tooltip. */
export function headHtml(keys, sort, headTitle, combAbAlone = false) {
  // The arrow is drawn by board.css (th.s::after) in room every sortable header keeps, so a sort moves no column; .up flips it.
  const on = (k) => (sort.key === k ? (sort.dir < 0 ? " s" : " s up") : "");
  const cell = (k) => {
    if (k === "name") return `<th class="pl${on("name")}" data-sort="name">Player</th>`;
    if (k in CTL_HEAD) return `<th class="ctl" title="${CTL_HEAD[k]}"></th>`;
    if (k === "thumbs") return `<th class="bmp" title="Thumbs: raise or lower his projection"></th>`;
    const c = FIG_COLS[k];
    return `<th class="${c.cls}${on(k)}" data-sort="${k}"${c.head ? ` title="${esc(headTitle(c))}"` : ""}>${k === "proj_own" && combAbAlone ? `${c.label}*` : c.label}</th>`;
  };
  return `${bandRowHtml(keys)}<tr>${keys.map((k, i) => addClass(cell(k), famClass(keys, i))).join("")}</tr>`;
}

/** The band row over the column headers: one title spanning each run of shown columns in the projection family ("Projections / Tonight") and the stats family ("Season"); every other run is an empty spacer. Drawn only while a Season column is shown: a lone Projections band labels the only group there is (Adam 2:48 PM 12-24, idea 7). */
export function bandRowHtml(keys) {
  const runs = [];
  keys.forEach((k, i) => {
    const b = BAND[famOf(k)] ?? "",
      last = runs[runs.length - 1];
    if (last && last.b === b && (b === "" || famOf(keys[i - 1]) === famOf(k))) last.n++;
    else runs.push({ b, f: famOf(k), n: 1, gd: famClass(keys, i).includes(" gd") });
  });
  if (!runs.some((r) => r.f === "s" && r.b)) return "";
  return `<tr class="bandrow">${runs.map((r) => (r.b ? `<th class="band g${r.f}${r.gd ? " gd" : ""}" colspan="${r.n}">${esc(r.b)}</th>` : `<th class="bandgap" colspan="${r.n}"></th>`)).join("")}</tr>`;
}

/** A number he typed on a man who is Out: kept, drawn struck (his number, not the 0 he projects), and used once he is In (figures.js projAside, the merge's own rule). */
const struckOut = (p) => projAside(p, p?.ovr?.projection);

/** The Floor and Floor val cells: both read-only. A man with no floor (the server put none, or p.floor is missing) gets the board's dash with the reason on hover, never a zero.
 *  Floor's hover is the server's plain sentence; Floor val is shaded on its own night's scale (x.fscale), as Val is. */
function floorCell(k, p, x, withWhy) {
  const col = FIG_COLS[k];
  if (!isNum(p.floor)) return `<td class="${col.cls}">${x.dash(withWhy(p.floor_why || col.title))}</td>`;
  if (k === "floor") {
    const why = p.floor_why ? ` title="${esc(withWhy(p.floor_why))}"` : "";
    return `<td class="${col.cls}"${why}><span class="v">${p.floor.toFixed(1)}</span></td>`;
  }
  const fv = floorValue(p);
  if (fv === null) return `<td class="${col.cls}">${x.dash(withWhy(col.title))}</td>`;
  const vl = valueLook(x.fscale, p, floorValue, "floor value");
  return `<td class="${col.cls}${vl.cls}"${vl.style}${vl.tip ? ` title="${esc(withWhy(vl.tip))}"` : ""}><span class="v">${fv.toFixed(2)}</span></td>`;
}

/** Adam's overrides (server/slate/overrides.js): a click on Proj or Own opens its editor; a typed number wears the marker
 *  with the base on hover; Val follows the effective projection. */
function figCell(k, p, x) {
  const col = FIG_COLS[k],
    v = p[k],
    dash = x.dash;
  // A figure's own hover keeps its use and carries why the row is greyed after it, as it hides the row's own hover.
  const also = x.why ?? "";
  const withWhy = (t) => (also ? `${t} · ${also}` : t);
  if (k === "floor" || k === "floor_value") return floorCell(k, p, x, withWhy);
  if (k === "projection")
    return `<td class="${col.cls}${struckOut(p) ? " ostruck" : ""}"${projTitle(p) || struckOut(p) ? ` title="${esc([projTitle(p), struckOut(p) ? "Your number is kept while he is Out; it counts once he is In" : ""].filter(Boolean).join(" · "))}"` : ""}>${bumpFigureHtml(p, struckOut(p) ? p.ovr.projection.toFixed(1) : v == null ? dash(p.proj_note ?? col.title) : v.toFixed(1), also)}</td>`; // struck: his kept number, the projection itself is 0 (round 2 item 4)
  if (k === "dk_tonight") return tonightCell(p, col, dash, withWhy, x.mark?.d);
  if (k === "value" || k === "proj_own") {
    const own = k === "proj_own",
      typed = own && p.ovr?.proj_own != null;
    // what the figure under his number is (Adam 2:23 PM 12-02), or why Comb% is blank for him: never TwoGun's alone (Adam 3:11 PM 12-05)
    const abWhy =
      p.our_own != null ? `Comb%: ${p.our_own_note ?? "the average of AB% and TG%"}` : (p.our_own_note ?? "");
    const edit = own
      ? ` data-edit="own" data-id="${esc(p.dk_id)}" title="${esc(withWhy(typed ? `Your number. Base ${p.base?.proj_own == null ? "none" : p.base.proj_own.toFixed(1) + "%"}${abWhy ? ` (${abWhy})` : ""}; click to change it, or reset the row` : `${abWhy ? `${abWhy}. ` : ""}Click to type your own projected ownership`))}"`
      : "";
    const vcls = `v${own ? " ov-own" : ""}${typed ? " ov-typed" : ""}`;
    const movedNote =
      !own && p.base && p.base.value !== p.value
        ? `From the ${p.ovr?.projection != null ? (p.auto?.proj && !p.ovr?.steps ? "console" : "typed") : "bumped"} projection; base ${p.base.value == null ? "none" : p.base.value.toFixed(2)}`
        : "";
    if (v == null) return `<td class="${col.cls}"><span class="${vcls}"${edit}>${dash(col.title)}</span></td>`;
    const vl = own ? { cls: "", style: "", tip: "" } : valueLook(x.vscale, p);
    const tdTitleText = [vl.tip, movedNote].filter(Boolean).join(" · "); // the scale's hover, then the bump's note when there is one
    const tdTitle = tdTitleText ? ` title="${esc(withWhy(tdTitleText))}"` : "";
    return `<td class="${col.cls}${vl.cls}"${vl.style}${tdTitle}><span class="${vcls}"${edit}>${k === "value" ? v.toFixed(2) : v.toFixed(1) + "%"}</span></td>`;
  }
  if (k === "solo_own" || k === "tg_own") {
    // read-only: AB% our model alone (Adam 1:10 PM 12-03), TG% TwoGun's own figure (Adam 2:10 PM 12-10); the why in the hover
    const why = k === "tg_own" ? "TwoGun's projected ownership" : `AB%: ${p.solo_own_note ?? "our model alone"}`;
    return v == null
      ? `<td class="${col.cls}"><span class="v">${dash(k === "tg_own" ? col.title : (p.solo_own_note ?? col.title))}</span></td>`
      : `<td class="${col.cls}" title="${esc(withWhy(why))}"><span class="v">${v.toFixed(1)}%</span></td>`;
  }
  if (k === "main_min") {
    const m = p.ours?.main_minutes;
    return isNum(m)
      ? `<td class="${col.cls}" title="${esc(withWhy(col.head))}"><span class="v">${m.toFixed(1)}</span></td>`
      : `<td class="${col.cls}">${dash(col.title)}</td>`;
  }
  if (k === "new_min")
    return isNum(v)
      ? `<td class="${col.cls}" title="${esc(withWhy(p.new_min_note ?? col.head))}"><span class="v">${v.toFixed(1)}</span></td>`
      : `<td class="${col.cls}">${dash(p.new_min_note ?? col.title)}</td>`;
  if (k === "min_swing")
    return v == null
      ? `<td class="${col.cls}"><button type="button" class="nofig" title="${esc(p.min_swing_note ?? col.title)}">none</button></td>` // a word, not a bare dash; a tap says why (foot-notes.js), a touch screen having no hover
      : consCell(v, col.cls, withWhy(p.min_swing_note ?? col.head));
  if (k === "opp") return `<td class="${col.cls}">${oppCellInner(p, Boolean(x.oppOpen?.(p.dk_id)), dash)}</td>`; // the toggle opens the breakdown under the row (rowEntries)
  if (k === "pace") return `<td class="${col.cls}">${paceCellInner(p, dash)}</td>`;
  if (k === "pos") {
    const t = posText(p);
    return `<td class="${col.cls}">${t ? esc(t) : dash(col.title)}</td>`;
  }
  if (k === "dk_per_min") {
    const note = p.dk_per_min_note,
      tag = p.dk_per_min_tag;
    if (v == null) return `<td class="${col.cls}">${dash(note ?? col.title)}</td>`;
    const hover = note ?? "Season average from Basketball-Reference; doesn't change with tonight's news";
    return `<td class="${col.cls}${tag ? " tagged" : ""}" title="${esc(withWhy(hover))}">${v.toFixed(2)}${tag ? `<sup class="tg${tag === "LY" ? " ly" : ""}">${esc(tag)}</sup>` : ""}</td>`;
  }
  const shown = v == null ? dash(col.title) : k === "salary" ? money(v) : v.toFixed(1);
  // Minutes set in the console stay across pulls, as a typed projection does, so they wear its marker and name TwoGun's figure.
  if (k === "minutes") {
    // Min is typeable (Adam, 11-07): what he types or steps goes to the console as his adjustment on the model's figure (Adam 6:23 PM 12-23), and the console sends the board his minutes and projection.
    const adj = x.mark?.a ?? null,
      mk = adj ?? x.mark?.m,
      applied = v != null && hisMin(p),
      tg = tgMin(p);
    const tgText = `TwoGun's ${typeof tg === "number" ? wholeText(tg) : "none"}`;
    const used = Boolean(mk);
    const hover = adj
      ? `The model's ${typeof adj.live === "number" ? wholeText(adj.live) : "figure (none)"} with your ${adjText(adj.v)} adjustment, which moves with the model; ${tgText}. Click to type his minutes`
      : mk
        ? `Your typed minutes; ${tgText}. Click to change them`
        : applied
          ? `From the console; ${tgText}. Click to type his minutes`
          : "Click to type his minutes; Proj = Min × DK/min";
    const gap = checkGapOf(p),
      warn = gap ? `<i class="gapw" title="${esc(gapTitle(gap))}">⚠</i>` : "";
    return `<td class="${col.cls}"><span class="cu">${mk ? undoChipHtml(p.dk_id, adj ? "a" : "m", mk) : ""}</span>${stepHtml(`<span class="cedit${used ? " ctyped" : applied ? " min-typed" : ""}" data-edit="cmin" data-id="${esc(p.dk_id)}" title="${esc(withWhy(hover))}">${v == null ? shown : wholeText(v)}</span>`, p.dk_id, p.team, v == null, wholeChange(adj ? adjShown(adj.live, adj.v) : ""))}${warn}</td>`; // his change stands in the plus's or the minus's place; the gap mark sits right of the stepper and the undo chip left of it, each hung out of the flow (board-cells.css), so the stepper stays centred with or without them
  }
  return `<td class="${col.cls}">${shown}</td>`;
}

/** A lock or exclude button for a mode whose saved picks the server could not read (review 11-20, money): "?" (unknown, never blank); a
 *  click still saves this mode's lists, which replaces the unreadable ones (the old file kept beside them). */
const unknownPick = (id, kind, why) =>
  `<button class="${kind === "lock" ? "lk" : "ex"} unk" data-${kind}="${id}" title="${esc(`Unknown: ${why}. A click here saves new ${kind === "lock" ? "locks" : "excludes"} for this mode.`)}">?</button>`;

/**
 * One player row. x: { dash, when(stamp), colourOf(team), lock, ex (Sets of dk_ids), picksUnknown (why the open mode's picks are unknown, or null),
 * L (lateSwap view or null), inl (Set of the lineup on show, or null), blocks (Map of dk_id to why he cannot go into the
 * working lineup, or null: a greyed row, its figures and controls still there, standard A18), marks(dk_id) (board-marks.js: his S chip and typed minutes and DK/min, or null), no (Set of the
 * open mode's NO men, no-picks.js, or null), oppOpen(dk_id) (his
 * opponent breakdown is open: the Opp toggle's arrow) }. The Min % and Max % boxes are on the player card (card-figures.js, Adam 3:21 PM 12-09).
 */
export function rowHtml(p, keys, x) {
  const c = x.colourOf(p.team),
    id = esc(p.dk_id),
    L = x.L,
    dash = x.dash;
  const why = L ? null : (x.blocks?.get(p.dk_id) ?? null);
  const lk = x.lock.has(p.dk_id),
    ex = x.ex.has(p.dk_id),
    no = Boolean(x.no?.has(p.dk_id)); // NO (no-picks.js): x.no is the open list, the late swap list in late swap mode
  x = { ...x, mark: x.marks?.(p.dk_id) ?? null }; // the console's word on him (board-marks.js): S chip, typed minutes and DK/min
  const gone = L && L.started.has(p.dk_id) && !L.inLineup.has(p.dk_id);
  // Any started man's lock and exclude are off in the mode: excluding a frozen man would only make the build fail.
  const btn = (title) => (L && L.started.has(p.dk_id) ? ` disabled title="Game started"` : ` title="${title}"`);
  // The row's reset sits at the player cell's right edge (the reset is always drawn, hidden when the row has
  // nothing to reset, so the column never changes width).
  const ovr = hasResettable(p);
  const tools = `<span class="ovt"><button class="rs${ovr ? "" : " off"}" data-reset="${id}" title="${ovr ? `Reset ${esc(p.name)}'s typed projection, ownership and bump (his star stays)` : hisMin(p) ? "His minutes are set in the console; change or clear them there" : `Nothing typed on the board to reset`}"${ovr ? "" : ' disabled tabindex="-1"'}>↺</button></span>`;
  const cell = (k) => {
    switch (k) {
      case "star":
        return `<td class="ctl"><button class="fav${p.starred ? " on" : ""}" data-star="${id}" title="${p.starred ? "Unstar" : "Star"}">${p.starred ? "★" : "☆"}</button></td>`;
      case "name":
        return `<td class="pl"><div class="who">${logo(p.team)}<div class="nm"><div class="l1"><button class="name" data-dk-id="${id}">${esc(p.name)}</button>${noTagHtml(no, Boolean(L))}${starterChipHtml(x.mark?.chip)}${restDot(p)}${statusBadge(p, x.mark?.inj, x.mark?.settled)}</div><div class="l2">${underName(p, `${posUnder(p)}${esc(p.team)} ${p.oppText ? esc(p.oppText) : dash("no opponent in this slate file")} · ${p.tip ? esc(x.when(p.tip)) : dash("no tip time in this slate file")}`)}</div></div>${tools}</div></td>`;
      case "thumbs":
        return `<td class="bmp">${bumpControlHtml(p)}</td>`;
      // Late Optimize: the lock is the mode's own (rowPin: any spot, or a Started man's at the position tab's slot); a Build lock is still set from the player card.
      case "lock":
        return `<td class="ctl${L ? " ls" : ""}">${L ? rowPin(p, L, x.tab) : x.picksUnknown ? unknownPick(id, "lock", x.picksUnknown) : `<button class="lk${lk ? " on" : ""}" data-lock="${id}"${btn("Lock")}>${ICON.lock}</button>`}</td>`;
      case "no":
        return noCellHtml(p, no, Boolean(L), Boolean(L?.started?.has(p.dk_id)));
      case "exclude":
        return `<td class="ctl">${x.picksUnknown && !L ? unknownPick(id, "excl", x.picksUnknown) : `<button class="ex${ex ? " on" : ""}" data-excl="${id}"${btn("Exclude")}>${ICON.x}</button>`}</td>`;
      default:
        return figCell(k, p, { ...x, why });
    }
  };
  return `<tr class="team${lk ? " locked" : ""}${ex ? " excl" : ""}${outFor(p, { engine: true }) ? " isout" : ""}${doubtfulNow(p) ? " isdoubt" : ""}${no ? " isno" : ""}${gone ? " started" : ""}${!L && x.begun?.has(p.dk_id) ? " begun" : ""}${L ? " pk" : why ? " blk" : " pk"}${x.inl?.has(p.dk_id) ? " inl" : ""}" data-row="${id}" style="--t1:${c.t1};--t2:${c.t2}"${gone ? ` title="His game has started: Late optimize will not add him. If he is in your entry, press his lock on the tab of his DraftKings spot"` : why ? ` title="${esc(why)}"` : ""}>${keys.map((k, i) => addClass(cell(k), famClass(keys, i))).join("")}</tr>`;
}

/** The men whose game has started, while another game of the slate has not: a Set of dk_ids. Empty before the first tip and once every game has started, so a finished slate reads
 *  plainly; a tip nobody can read counts as not started. Pure. */
export function begunMen(players, nowMs, refMs = nowMs) {
  const begun = new Set();
  let waiting = 0;
  for (const p of players ?? []) {
    const t = tipMs(p.tip, refMs);
    if (t != null && t <= nowMs) begun.add(p.dk_id);
    else waiting++;
  }
  return waiting ? begun : new Set();
}

/** The table body's entries for one man (row-patch.js draws each as one element): his row, then his opponent breakdown when it is open and the Opp column is shown
 *  (Adam 3:21 PM 12-09, direction A: an inline strip under the row; shut, it takes no room). x: rowHtml's, with oppOpen(dk_id). */
export function rowEntries(p, keys, x) {
  const id = String(p.dk_id),
    row = { id, html: rowHtml(p, keys, x) };
  const strip = keys.includes("opp") && x.oppOpen?.(p.dk_id) ? oppStripHtml(p, keys.length, x.dash) : "";
  return strip ? [row, { id: `${id}~opp`, html: strip }] : [row];
}
