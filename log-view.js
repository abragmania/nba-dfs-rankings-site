// The Log tab's pure half (Adam 6:05 PM 11-21: "simply logs every (projection-related) change made ... It's searchable and you can filter by team"): the filters, the search and the markup.
// The lines come from GET /api/slate/<slate>/change-log (server/slate/change-log.js), newest first. Nothing here reads the page or the network; log-tab.js draws and listens.
import { esc, logo } from "./board-util.js";

/** The By filter's choices, in order: key -> label. News holds the lineup check's flips too. */
export const BY_FILTERS = Object.freeze([
  ["all", "All"],
  ["you", "You"],
  ["news", "News"],
  ["engine", "Engine"],
  ["pull", "Pull"],
  ["console", "Console"],
]);
const OFFICIAL = "the NBA's official lineup read"; // server/slate/change-log.js OFFICIAL_LINEUP_BY (this page module never loads server code; tests/change_log.test.mjs holds them equal)
const BY_OF = {
  you: ["you"],
  news: ["news", "lineup check", OFFICIAL],
  engine: ["engine"],
  pull: ["pull"],
  console: ["console"],
};
const BY_LABEL = {
  you: "You",
  news: "News",
  "lineup check": "Lineup check",
  [OFFICIAL]: "NBA official lineup",
  engine: "Engine",
  pull: "Pull",
  console: "Console",
};
const KIND_WORD = { out_in: "In / Out", role: "Role", minutes: "Minutes", projection: "Projection", thumb: "Thumb" };
/** The most rows drawn at once; the rest are counted at the foot (G62) and a search or filter narrows them. */
export const ROW_CAP = 1500;
/** A change's size (Adam 11:35 AM 11-30: "highlight the ones where something major changes vs these tiny/minor changes"): big at or past these, small under SMALL_MOVE on both. */
export const BIG_MINUTES = 3.0; // minutes: big on its own
export const BIG_MINUTES_FLOOR = 2.0; // minutes: big when also BIG_MINUTES_SHARE of the from
export const BIG_MINUTES_SHARE = 0.2; // of the minutes' from
export const BIG_POINTS = 3.0; // DK points of projection: big on its own
export const BIG_POINTS_FLOOR = 1.5; // DK points: big when also BIG_POINTS_SHARE of the from
export const BIG_POINTS_SHARE = 0.1; // of the projection's from
export const SMALL_MOVE = 1.0; // minutes and DK points

/** What changed, in words: "Projection (GPP)". Pure. */
export const whatWord = (r) => `${KIND_WORD[r.kind] ?? r.kind}${r.mode ? ` (${r.mode})` : ""}`;
/** A from or to value as shown: a number to one decimal, a word as it is, a missing one as an em dash. Pure. */
export const valueText = (v) => (typeof v === "number" ? v.toFixed(1) : v == null || v === "" ? "—" : String(v));
/** The writer as shown. Pure. */
export const byWord = (by) => BY_LABEL[by] ?? String(by ?? "");

const ET_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const ET_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** A line's time in Eastern: "6:12 PM", with the weekday when it is not the day of `refIso` (the newest line). Pure. */
export function timeText(iso, refIso = null) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "—";
  const t = ET_TIME.format(ms).replace(/[  ]/g, " ");
  const ref = Date.parse(refIso ?? "");
  return Number.isFinite(ref) && ET_DATE.format(ms) !== ET_DATE.format(ref) ? `${ET_DAY.format(ms)} ${t}` : t;
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const diff = (a, b) => (isNum(a) && isNum(b) ? Math.round((b - a) * 100) / 100 : null); // to the hundredth, so a 3.0 move is 3.0 and not 2.9999
/** The line's own move, to one decimal with its sign ("+0.4", "−1.8", "0.0"); "—" for In/Out, role or a missing figure. Pure. */
export function moveText(r) {
  const d = diff(r?.from, r?.to);
  return d === null ? "—" : d > 0 ? `+${d.toFixed(1)}` : d < 0 ? `−${(-d).toFixed(1)}` : "0.0";
}

/** A move (absolute) is big: `at` or more, or `floor` or more and `share` or more of its from (a from of 0 or missing is judged on `at` alone). Pure. */
const bigMove = (move, from, at, floor, share) =>
  move !== null &&
  (move >= at ||
    (move >= floor && isNum(from) && from !== 0 && move >= Math.round(share * Math.abs(from) * 100) / 100));

/**
 * How big a change is: "big" when he went In or Out or his role changed; his minutes moved BIG_MINUTES or more, or BIG_MINUTES_FLOOR or more and BIG_MINUTES_SHARE or more of their from (a
 * minutes line's own move, else min_from to min_to, judged the same way); or his projection moved BIG_POINTS or more, or BIG_POINTS_FLOOR or more and BIG_POINTS_SHARE or more of its from
 * (the lead's render of 11-29: a bench man's 1.3 to 1.7 is not big). "small" when the projection moved under SMALL_MOVE and the minutes under SMALL_MOVE (or are missing); otherwise "normal". Pure.
 */
export function changeSize(r) {
  if (r?.kind === "out_in" || r?.kind === "role") return "big";
  const own = diff(r?.from, r?.to),
    isMin = r?.kind === "minutes";
  const min = isMin ? own : diff(r?.min_from, r?.min_to),
    proj = isMin ? null : own;
  const m = min === null ? null : Math.abs(min),
    p = proj === null ? null : Math.abs(proj);
  if (bigMove(m, isMin ? r.from : r?.min_from, BIG_MINUTES, BIG_MINUTES_FLOOR, BIG_MINUTES_SHARE)) return "big";
  if (bigMove(p, r?.from, BIG_POINTS, BIG_POINTS_FLOOR, BIG_POINTS_SHARE)) return "big";
  return (p === null || p < SMALL_MOVE) && (m === null || m < SMALL_MOVE) ? "small" : "normal";
}

/** The words a search looks through for one line: what each column shows and the why. Pure. */
const haystack = (r) =>
  [
    r.name,
    r.team,
    whatWord(r),
    valueText(r.from),
    valueText(r.to),
    valueText(r.min_from),
    valueText(r.min_to),
    moveText(r),
    moveText(r).replace("−", "-"),
    byWord(r.by),
    r.by,
    r.why,
  ]
    .join(" ")
    .toLowerCase();

/**
 * The change lines a view shows: rows (newest first) with the start markers left out, then the team filter (a Set of team codes; empty: every team), the By filter (BY_FILTERS key) and the search
 * (every word must be found in the player, team, what changed, the values, the writer or the why). Order kept. Pure.
 */
export function filterRows(rows, { q = "", teams = new Set(), by = "all" } = {}) {
  const words = String(q ?? "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean),
    allowed = by === "all" ? null : new Set(BY_OF[by] ?? [by]);
  return (rows ?? []).filter(
    (r) =>
      r.kind !== "start" &&
      r.kind !== "roster" &&
      (!teams.size || teams.has(r.team)) &&
      (!allowed || allowed.has(r.by)) &&
      (!words.length || words.every((w) => haystack(r).includes(w))),
  );
}

/** One line a man per change: his minutes line goes when his projection line of the same moment is there, as that line already shows his minutes before and after. Order kept. Pure. */
export function oneLineEach(rows) {
  const key = (r) => `${r.at}|${r.dk_id ?? r.name}`,
    shown = new Set(rows.filter((r) => r.kind === "projection" && isNum(r.min_to)).map(key));
  return rows.filter((r) => r.kind !== "minutes" || !shown.has(key(r)));
}

/** The small moves of one update, folded: each item a row, or { fold (its key), rows } standing where the first of them stood. His own changes and a lone small move stay rows. Pure. */
export function foldSmall(rows) {
  const groups = new Map(),
    key = (r) => (r.by !== "you" && changeSize(r) === "small" ? `${r.at}|${r.by}` : null);
  for (const r of rows) {
    const k = key(r);
    if (k) groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return rows.flatMap((r) => {
    const k = key(r),
      g = groups.get(k);
    if (!g || g.length < 2) return [r];
    return g[0] === r ? [{ fold: k, rows: g }] : [];
  });
}

/** The teams the chips offer: the slate's (its board), then any a line names that the board does not, sorted. Pure. */
export function chipTeams(slateTeams, rows) {
  const out = new Set(slateTeams ?? []);
  for (const r of rows ?? []) if (r.team) out.add(r.team);
  return [...out].sort();
}

/** The direction of a numeric move, for its colour: "up", "dn" or "". Pure. */
const dirOf = (r) =>
  typeof r.from === "number" && typeof r.to === "number"
    ? r.to > r.from
      ? "up"
      : r.to < r.from
        ? "dn"
        : ""
    : r.kind === "out_in"
      ? r.to === "Out"
        ? "dn"
        : r.to === "In"
          ? "up"
          : ""
      : "";

/** The top bar: search, team chips with logos (All first), the By filter. Pure. */
export function barHtml({ q = "", teams = [], on = new Set(), by = "all" }) {
  const chip = (t) =>
    `<button class="chip tchip${on.has(t) ? " on" : ""}" data-lgteam="${esc(t)}" title="Only ${esc(t)}'s changes (click again to drop)">${logo(t, "xs")}${esc(t)}</button>`;
  const byChip = ([k, label]) => `<button class="lg-by${by === k ? " on" : ""}" data-lgby="${k}">${label}</button>`;
  return (
    `<div class="lg-bar"><input id="lgSearch" class="lg-search" type="search" placeholder="Search player, team or words" value="${esc(q)}" autocomplete="off" spellcheck="false">` +
    `<div class="lg-teams"><button class="chip tchip lg-all${on.size ? "" : " on"}" data-lgteam="" title="Every team">All</button>${teams.map(chip).join("")}</div>` +
    `<span class="lg-k">By</span><span class="lg-bys">${BY_FILTERS.map(byChip).join("")}</span></div>`
  );
}

/** A fold's line: when, which teams, how many men moved a little, and who with how much; a click opens it. Pure. */
function foldHtml(f, ref, open) {
  const r = f.rows[0],
    by = String(r.by ?? "").replace(/\s+/g, "-"),
    teams = [...new Set(f.rows.map((x) => x.team).filter(Boolean))],
    who = f.rows.map((x) => `${x.name} ${moveText(x)}`).join(", ");
  return (
    `<tr class="lg-fold${open ? " open" : ""}" data-lgfold="${esc(f.fold)}" title="${open ? "Hide" : "Show"} the small moves"><td class="lg-at">${esc(timeText(r.at, ref))}</td>` +
    `<td class="lg-sm" colspan="7"><span class="lg-car">${open ? "▾" : "▸"}</span>${f.rows.length} small moves ${teams.map((t) => `<span class="lg-st">${logo(t, "xs")}<b>${esc(t)}</b></span>`).join(" ")}</td>` +
    `<td class="lg-bw"><span class="lg-tag b-${esc(by)}">${esc(byWord(r.by))}</span></td><td class="lg-why" title="${esc(who)}">${esc(who)}</td></tr>`
  );
}

/** The table of change lines (at most ROW_CAP), the small moves of each update folded to one line unless its key is in `open`. ref: the newest line's time, so an older day's line carries its weekday. Pure. */
export function tableHtml(rows, ref = null, open = null, none = false) {
  if (!rows.length) return `<div class="lg-empty">${none ? "No changes yet." : "No change matches."}</div>`;
  const lines = open
    ? foldSmall(rows.slice(0, ROW_CAP)).flatMap((x) => (x.fold && open.has(x.fold) ? [x, ...x.rows] : [x]))
    : rows.slice(0, ROW_CAP);
  const body = lines
    .map((r) => {
      if (r.fold) return foldHtml(r, ref, open.has(r.fold));
      const d = dirOf(r),
        by = String(r.by ?? "").replace(/\s+/g, "-"),
        mv = moveText(r);
      return (
        `<tr class="lg-${changeSize(r)}"><td class="lg-at">${esc(timeText(r.at, ref))}</td><td class="lg-tm">${r.team ? `${logo(r.team, "xs")}<b>${esc(r.team)}</b>` : "—"}</td>` +
        `<td class="lg-nm">${r.dk_id ? `<span class="nm" role="button" tabindex="0" data-dk-id="${esc(r.dk_id)}">${esc(r.name ?? r.dk_id)}</span>` : esc(r.name ?? "—")}</td>` +
        `<td class="lg-wh">${esc(whatWord(r))}</td><td class="lg-ft"><span class="lg-f">${esc(valueText(r.from))}</span><span class="lg-ar ${d}">→</span><span class="lg-to ${d}">${esc(valueText(r.to))}</span></td>` +
        `<td class="lg-n">${esc(valueText(r.min_from))}</td><td class="lg-n">${esc(valueText(r.min_to))}</td><td class="lg-n lg-mv ${mv === "—" ? "" : d}">${esc(mv)}</td>` +
        `<td class="lg-bw"><span class="lg-tag b-${esc(by)}">${esc(byWord(r.by))}</span></td><td class="lg-why" title="${esc(r.why)}">${esc(r.why)}</td></tr>`
      );
    })
    .join("");
  return (
    `<table class="lg-t"><colgroup><col class="c-at"><col class="c-tm"><col class="c-nm"><col class="c-wh"><col class="c-ft"><col class="c-mb"><col class="c-ma"><col class="c-mv"><col class="c-bw"><col class="c-why"></colgroup>` +
    `<thead><tr><th>Time (ET)</th><th>Team</th><th>Player</th><th>What changed</th><th>From → To</th><th class="lg-n">Min before</th><th class="lg-n">Min after</th><th class="lg-n">Move</th><th>By</th><th>Why</th></tr></thead><tbody>${body}</tbody></table>`
  );
}

/**
 * The foot's lines (G64): rows shown of all, what was not drawn, older lines the answer left in the file, bad and repeated lines, when logging began, men new to the log or gone from the board
 * (`marks`: the start and roster lines, oldest first), and the last problem the app kept. Pure.
 */
export function footLines({
  shown,
  total,
  bad = 0,
  repeats = 0,
  older = 0,
  marks = [],
  state = "ok",
  writeProblem = null,
}) {
  const lines = [`${shown} of ${total} change${total === 1 ? "" : "s"} shown.`];
  if (shown > ROW_CAP)
    lines.push(
      `Only the newest ${ROW_CAP} are drawn; ${shown - ROW_CAP} more match. Search or pick a team to see them.`,
    );
  if (older)
    lines.push(
      `${older} older line${older === 1 ? " is" : "s are"} in the log file but not sent to this page (it carries the newest ${total - older}).`,
    );
  if (bad)
    lines.push(
      `${bad} line${bad === 1 ? "" : "s"} of the log could not be read and ${bad === 1 ? "is" : "are"} left out.`,
    );
  if (repeats)
    lines.push(
      `${repeats} line${repeats === 1 ? " repeats" : "s repeat"} one already shown (the same change copied in from the other computer) and ${repeats === 1 ? "is" : "are"} shown once.`,
    );
  if (state === "none") lines.push("Nothing has been logged on this slate yet: the first change made sets the base.");
  const cap = (s) => String(s ?? "").replace(/^./, (c) => c.toUpperCase());
  for (const s of [...marks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)))
    lines.push(`${timeText(s.at)} ET: ${cap(s.why)}.`);
  if (writeProblem) lines.push(`${timeText(writeProblem.at)} ET: ${cap(writeProblem.why)}.`);
  lines.push(
    "Logged: each change to a man's minutes, projection (Cash and GPP where they differ), In or Out and role, by the step that made it; a move under 0.1 is not logged.",
  );
  const n = (v) => v.toFixed(1);
  const pct = (v) => `${Math.round(v * 100)}%`;
  lines.push(
    `Highlighted: a big change (In or Out, a role change, minutes moved ${n(BIG_MINUTES)} or more, or ${n(BIG_MINUTES_FLOOR)} or more and ${pct(BIG_MINUTES_SHARE)} or more; the projection moved ${n(BIG_POINTS)} DK points or more, or ${n(BIG_POINTS_FLOOR)} or more and ${pct(BIG_POINTS_SHARE)} or more). Small moves (the projection moved under ${n(SMALL_MOVE)} point and the minutes under ${n(SMALL_MOVE)}) are muted, and those of one update share one line: click it to see each. Min before and Min after are his minutes logged before the change and on the board after it; a line logged before those columns existed shows — in both.`,
  );
  return lines;
}

/** The foot. Pure. */
export const footHtml = (lines) => `<div class="lg-foot">${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>`;
