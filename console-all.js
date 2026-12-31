// The Console's "All teams" news page and the cleaned fact rows (Adam 2:58-3:25 PM 11-17: "on the all teams page, I just want a list of news -- with the option to filter by team"; the News tab is gone).
// Pure strings, tested in node; console.js puts them on the page and owns the clicks (data-ca-filter, data-ca-dismiss, data-team-go, data-go-all). The facts are news-facts.js's, the data newsModel's:
// no second source. Main view: the list and its team filter only; every count of what was folded, unusable or still being watched is one muted line at the foot (G62, G64). Look: console-all.css (ca-).
import { esc, logo, nameOpen, outNameOpen } from "./board-util.js?v=5b33ff6366c6"; // no team logos on the filter chips: they were taken for the top-level team switcher (Adam 10:56 AM 12-02); each man's row carries his (R72, 12-25)
import { CONFLICT_HOLD_MIN } from "./news-facts.js?v=5b33ff6366c6";
import { timeLabel, noReadLine } from "./news-model.js?v=5b33ff6366c6";
import { footNotes, splitLines } from "./foot-notes.js?v=5b33ff6366c6";

const KIND_TITLE = {
  OUT: "Out",
  Q: "Questionable",
  D: "Doubtful",
  P: "Probable",
  IN: "Playing / available",
  START: "Starting",
  BENCH: "Out of the starting five",
  NOTE: "Note",
  INFO: "Note",
  CHECK: "The sources disagree",
};
/** A kind whose letter alone is not a tag he reads at a glance is a short word in capitals, as the other tags are (Q and D stay letters, as on the Player list). */
const CHIP_WORD = { P: "PROB" };
const REACT = {
  applied: ["ca-ok", "✓ Applied", "TwoGun's board carries this report"],
  waiting: ["ca-wait", "⚠ TwoGun hasn't reacted", "No change in TwoGun's minutes since this report"],
  newer: [
    "ca-wait ca-newer",
    "🕒 Newer than TwoGun's board",
    "Reported after the newest saved copy of TwoGun's board (a check that finds his board unchanged saves none), so TwoGun's numbers do not carry it yet",
  ],
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The minutes at stake as the row shows them: "14.1", "3.5 → 6.6", or an empty cell (never a stand-in figure). */
const minsHtml = (m) =>
  m
    ? `<span class="ca-m" title="Minutes at stake (TwoGun's board)"><b>${esc(m)}</b> min<small>TwoGun's</small></span>`
    : '<span class="ca-m ca-none"></span>';
const chipsHtml = (srcs) => (srcs.length ? srcs.map((s) => `<span class="ca-src">${esc(s)}</span>`).join("") : "");

/**
 * A row's name: a man's carries his team's logo and opens his player card, as the Player list's does (board.js reads data-dk-id, or data-out-name and data-out-team for a man with no id on the
 * fact); a team's line ("Five confirmed", "DEN lineup") stays plain words. Pure.
 */
export function manName(f) {
  const text = f.name ?? (f.team ? `${f.team} lineup` : "");
  if (!f.name || f.five || !f.team) return `<b>${esc(text)}</b>`;
  const open = f.man != null ? nameOpen(f.name, f.man, "b", "ca-nm") : outNameOpen(f.name, f.team, "b", "ca-nm");
  return `<span class="ca-man">${logo(f.team, "xs")}${open}</span>`;
}

/** A report note's man and what changed ("NBA injury report: Tobi Lawal Doubtful to Out", "Pat Spencer newly listed, Out"), or null for a note about anything else. */
const NOTED =
  /^(?:NBA injury report: )?(.+?) ((?:Out|Doubtful|Questionable|Probable|Available) to (?:Out|Doubtful|Questionable|Probable|Available)|newly listed, \S.*)$/;
/** A note's words: a man's note names him as every other row does (his logo, his name bold), and the source, which only the first of a report's notes carried, stays in the hover. */
function noteHtml(f) {
  const m = f.team && !f.five ? NOTED.exec(f.plain) : null;
  return m
    ? `<span class="ca-man">${logo(f.team, "xs")}${outNameOpen(m[1], f.team, "b", "ca-nm")}</span> <span class="ca-d">${esc(m[2])}</span>`
    : `<span class="ca-d">${esc(f.plain)}</span>`;
}

/**
 * One fact as a row. opts: { team: true on the landing (a team cell that opens that team's page), compact: true in a team's own strip (two lines, no team cell) }.
 * A source conflict ("Your call") carries the page's hide X (data-ca-dismiss), the one resolve control the lineup news has.
 *  more: a button after his words (his earlier news, landingHtml); older: an earlier row, shown under his newest.
 */
export function factRow(f, { team = true, compact = false, more = "", older = false } = {}) {
  const k = f.kind,
    chip = `<span class="ca-k ca-k-${esc(k)}" title="${esc(KIND_TITLE[k] ?? k)}">${esc(CHIP_WORD[k] ?? k)}</span>`;
  const react = f.conflict
    ? `<span class="ca-call" title="Two sources disagree and have for ${CONFLICT_HOLD_MIN} minutes or more: nothing is applied until you decide">Your call</span><button type="button" class="ca-x" data-ca-dismiss="${esc(f.conflict.id)}" data-ca-sig="${esc(f.conflict.signature)}" title="Hide this until a source changes">&#10005;</button>`
    : f.react && REACT[f.react]
      ? `<span class="${REACT[f.react][0]}" title="${esc(REACT[f.react][2])}">${REACT[f.react][1]}</span>`
      : "";
  // a note with nothing to its right (no minutes, reaction or source chip) takes those empty columns too, so a whole confirmed five stays on one line
  const wide = !compact && f.plain != null && !f.conflict && !f.react && !f.mins && !f.srcs.length;
  // a row with no minutes or reaction gives their room to its words (a whole five on one line) and keeps its source tags
  const span = !compact && !wide && !f.conflict && !f.react && !f.mins;
  const who =
    f.plain != null
      ? `<span class="ca-who${wide ? " ca-wide" : span ? " ca-span" : ""}" title="${esc(f.title ?? f.plain)}">${noteHtml(f)}${more}${f.sides?.length ? `<span class="ca-sides">${f.sides.map((s) => `<span>${esc(s)}</span>`).join("")}</span>` : ""}</span>`
      : `<span class="ca-who${span ? " ca-span" : ""}" title="${esc(f.title ?? "")}">${manName(f)}${f.detail ? ` <span class="ca-d">${esc(f.detail)}</span>` : ""}${more}</span>`;
  const tm = f.team
    ? `<button type="button" class="ca-tm" data-team-go="${esc(f.team)}" title="Open ${esc(f.team)}'s console page">${logo(f.team, "xs")}<b>${esc(f.team)}</b></button>`
    : '<span class="ca-tm ca-none">—</span>';
  // one time style down the list: another day's "8:12p" is written "8:12 PM", as today's rows are
  const at = f.time?.replace(/(\d:\d{2})([ap])$/, (m, t, x) => `${t} ${x.toUpperCase()}M`);
  const time = `<time>${esc(at ?? "—")}</time>`;
  if (compact)
    return `<div class="ca-row ca-c${f.conflict ? " ca-conf" : ""}" data-team="${esc(f.team ?? "")}">${time}${chip}${who}${f.conflict ? "" : minsHtml(f.mins)}<span class="ca-sub">${react}${chipsHtml(f.srcs)}</span></div>`;
  return `<div class="ca-row${f.conflict ? " ca-conf" : ""}${older ? " ca-old" : ""}" data-team="${esc(f.team ?? "")}">${time}${chip}${team ? tm : ""}${who}${wide ? "" : `${span ? "" : `${f.conflict ? "<span></span>" : minsHtml(f.mins)}<span class="ca-re">${react}</span>`}<span class="ca-srcs">${chipsHtml(f.srcs)}</span>`}</div>`;
}

/** The team bar's first chip, inserted into the console's own bar (console-depth.js switcherHtml, which this module does not edit): "All teams", lit while that page is on show. */
export function withAllChip(html, on) {
  const nav = '<nav class="teams" aria-label="Teams">';
  return html.replace(
    nav,
    `${nav}<button class="tm ca-all${on ? " on" : ""}" type="button" data-go-all="1" style="--tc:var(--am)" title="Tonight's lineup news, all teams">All teams</button>`,
  );
}
/** The console's team bar taken from a page already drawn for one team, with no team lit (the All teams page has its own header and no team on show). "" if the bar is not there. */
export const teamBarOf = (html) =>
  (/<nav class="teams"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "").replace(/class="tm on"/g, 'class="tm"');

/** The muted foot: the check's own lines, what was folded and why, what is under watch, who was read when. One paragraph; "" is never returned for a read (it always says when the sources were read). */
export const footHtml = (V, day = null) => `<p class="ca-foot">${footBits(V, day).map(esc).join(" ")}</p>`;
/** The same lines one by one (G62: each count and reason): the page shows only the warnings among them, the rest is the dropdown's Notes (Adam 12-01). Pure. */
export function footBits(V, day = null) {
  const { F, model, problem } = V,
    bits = [];
  bits.push(...(model.foot ?? []).map((l) => (/[.!?]$/.test(l) ? l : `${l}.`)));
  const fl = F.folded;
  if (fl.vague)
    bits.push(
      `${plural(fl.vague, "vague lineup-check note")} ("a man's status changed", "may-not-play list changed") folded into the facts above${fl.attached < fl.vague ? ` (${fl.vague - fl.attached} matched no report, so only counted)` : ""}.`,
    );
  if (fl.rollup) bits.push(`${plural(fl.rollup, "roll-up line")} of Monster's own reports folded into their facts.`);
  if (fl.repeats) bits.push(`${plural(fl.repeats, "repeated report")} merged into the newest.`);
  if (F.watching)
    bits.push(
      `${plural(F.watching, "source disagreement")} under watch, shown once held ${CONFLICT_HOLD_MIN} minutes${F.hold?.why ? ` (${F.hold.why})` : ""}.`,
    );
  const noRead = noReadLine(model);
  if (noRead) bits.push(noRead);
  for (const n of V.notes ?? []) bits.push(/[.!?]$/.test(n) ? n : `${n}.`);
  if (problem) bits.push(`Source disagreements could not be checked (${problem}).`);
  const A = model.asOf ?? {},
    at = (ms) => timeLabel(ms, { day }) ?? "not read";
  bits.push(
    `Sources read: Monster ${at(A.monster)} · RotoWire ${at(A.rotowire)} · RotoGrinders ${at(A.rotogrinders)}.`,
  );
  return bits;
}
/** What the All teams page keeps in view: only the warning lines, as one muted paragraph; "" with none. The rest goes to footNotes under "News". */
export function newsFootHtml(V, day = null) {
  const { warn, rest } = splitLines(footBits(V, day));
  footNotes.set("News", rest, warn);
  return warn.length ? `<p class="ca-foot">${warn.map(esc).join(" ")}</p>` : "";
}

/** The team codes of the slate in game order, then any team with players but no game row (so none vanishes from the filter). */
export const teamsOf = (model, order = []) => {
  const codes = [
      ...new Set([
        ...model.games.flatMap((g) => [g.away.code, g.home.code]),
        ...(model.orphans ?? []).map((o) => o.team),
      ]),
    ],
    rank = (t) => (order.includes(t) ? order.indexOf(t) : order.length);
  return codes
    .map((t, i) => [t, i])
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1])
    .map(([t]) => t); // the console's own team bar order when given
};

/** The man a fact is about, or null: a confirmed five, a source conflict (it waits on Adam) and a line about no one man stand alone. */
function manKey(f) {
  if (f.conflict || f.five || !f.team) return null;
  const name = f.plain == null ? f.name : NOTED.exec(f.plain)?.[1];
  return name ? `${f.team}|${name.toLowerCase()}` : null;
}
/** The facts as one line a man (design idea B25): [{ f, key, earlier }], f his newest and earlier the rest, newest first, each line where his newest stands. Pure. */
export function byMan(facts) {
  const seen = new Map(),
    out = [];
  for (const f of facts) {
    const key = manKey(f),
      was = key && seen.get(key);
    if (was) {
      was.earlier.push(f);
      continue;
    }
    const line = { f, key, earlier: [] };
    if (key) seen.set(key, line);
    out.push(line);
  }
  return out;
}
function lineHtml({ f, key, earlier }, opened) {
  if (!earlier.length) return factRow(f);
  const open = opened.has(key),
    more = ` <button type="button" class="ca-more" data-ca-man="${esc(key)}" aria-expanded="${open}">${open ? "hide earlier" : `+${earlier.length} earlier`}</button>`;
  return factRow(f, { more }) + (open ? earlier.map((x) => factRow(x, { older: true })).join("") : "");
}

/**
 * The All teams page. V: newsView's answer { model, F, notes, problem }; filter: a team code or "" for all (a team that is not on the slate counts as all). The chip row is the filter; the list is the facts.
 * pagesOpen: the team bar above is unfolded. The phone folds it behind the header's "Team pages" button (phone.css), so one team filter is in view and the news starts high; wider screens show the bar and no button.
 * opened: the men (byMan keys) whose earlier news is on show.
 */
export function landingHtml(V, filter = "", order = [], pagesOpen = false, opened = new Set()) {
  const teams = teamsOf(V.model, order),
    sel = teams.includes(filter) ? filter : "";
  const lines = byMan(V.F.facts),
    count = (t) => lines.filter((l) => l.f.team === t).length,
    all = lines.length;
  const chips = [
    `<button type="button" class="ca-chip${sel ? "" : " on"}" data-ca-filter="">All <b>${all}</b></button>`,
    ...teams.map(
      (t) =>
        `<button type="button" class="ca-chip${t === sel ? " on" : ""}${count(t) ? "" : " ca-quiet"}" data-ca-filter="${esc(t)}" title="${esc(t)}: ${plural(count(t), "item")}">${esc(t)} <b>${count(t)}</b></button>`,
    ),
  ].join("");
  const shown = sel ? lines.filter((l) => l.f.team === sel) : lines;
  const rows =
    shown.map((l) => lineHtml(l, opened)).join("") ||
    `<div class="ca-empty">${sel ? `No lineup news for ${esc(sel)} tonight.` : "No lineup news tonight."}</div>`;
  return (
    `<section class="ca"><header class="ca-h"><h1>Tonight's lineup news</h1><span class="ca-n">newest first · ${sel ? `${esc(sel)} only · ` : ""}${plural(shown.length, "item")}</span><button type="button" class="ca-pages" data-ca-pages="1" aria-expanded="${pagesOpen}">Team pages</button></header>` +
    `<div class="ca-chips">${chips}</div><div class="ca-list">${rows}</div>${newsFootHtml(V, V.model.day)}</section>`
  );
}
