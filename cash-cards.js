// The Cash ranks' markup (Adam 2:17-3:41 PM 12-07; the lead's pick of position columns; the design pass 12-08): pure strings, drawn by cash-view.js and tested in node. A card is one fixed size
// (cardHtml says its parts): his face, name and chips (position, a quiet Bench chip for a man not in his five tonight: Adam 10:45 AM 12-08, salary), one big number (his share of tonight's
// near-optimal lineups, question Q90) with its count, a muted line of where he sits, a quiet line of figures, at most two lines of notes (the full note on hover or focus) and a footer of quiet
// icons: If out, If start and the Player list's own lock and exclude (data-lock, data-excl: board.js's one click handler). A column shows its first COLUMN_TOP cards and a Show all.
import { esc, money, logo, ICON, questionBadge, wholeText } from "./board-util.js";
import { isNum, valuePer1k } from "./figures.js";
import {
  lockWords,
  noLockWords,
  lockRuleOf,
  MIN_MINUTES,
  LOCK_GAP,
  shareWords,
  sharePct,
  lockNeed,
} from "./cash-rank.js";
import { COLUMN_TOP } from "./cash-place.js";
import { partsWords, SCORE_WORDS, CASH_SCORE } from "./cash-score.js";
import { oddsPct, oddsLine, oddsHover } from "./q-odds.js";

const f1 = (v) => (isNum(v) ? v.toFixed(1) : "—");
/** A note's parts as html: injured names carry the colour (Out red, Questionable soft amber); a caution only its marker and word (never colour alone), the clause plain. */
const partHtml = (x) =>
  x.tone === "caution"
    ? `<b class="t-caution"><i class="cc-mk" aria-hidden="true">▲</i>${esc(x.t.trim())}</b> `
    : x.tone
      ? `<b class="t-${x.tone}">${esc(x.t)}</b>`
      : esc(x.t);
const noteHtml = (n) => `<span class="cc-n">${n.parts.map(partHtml).join("")}</span>`;
export const noteText = (notes) => notes.map((n) => n.parts.map((x) => x.t).join("")).join("; ");

/** His column and number, "SF 2" (a lock counts in his column too; his L tag goes before it: metaHtml). Pure. */
const rankHtml = (e) =>
  `<span class="cc-rk" title="${e.lockNo ? `A lock tonight (L${e.lockNo}), ` : ""}${esc(e.pos)} ${e.posNo} of the ${esc(e.pos)} column">${esc(e.pos)} ${e.posNo}</span>`;

/** His face (Adam 11:25 AM 12-08): the headshot over his team's logo, so a man with no headshot, or one that does not load (cash-view.js hides it), shows the logo, never a broken image. src: the image's address or null. Pure. */
export const faceHtml = (p, src) =>
  `<span class="cc-face">${logo(p.team)}${src ? `<img class="cc-hs" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""}</span>`;

/** The quiet Bench chip by the position chip (Adam 10:45 AM 12-08: small, not a warning): a man whose role tonight is set and is not starter. Pure. */
export const benchChip = (p) =>
  p.role_tonight != null && p.role_tonight !== "starter"
    ? `<span class="cc-bench" title="Not in his team's five tonight">Bench</span>`
    : "";
/** The card's corner line: his count of tonight's near-optimal lineups, or that they are being worked out. n: tonight's count (null before the first answer). Pure. */
export const cornerWords = (r, n) =>
  r.score === null || n === null ? "near-optimal lineups being worked out" : shareWords(r.k, n);

// The footer's what-if icons (the design pass, Adam 12-08: quiet icons that brighten on hover and keyboard focus): sit him out, start him. Each keeps its words as its label and tooltip.
const SVG = (d) =>
  `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
const ICON_OUT = SVG("M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 1 0 0-12.5zM3.6 3.6l8.8 8.8");
const ICON_START = SVG("M8 13V4M4.25 7.5L8 3.75l3.75 3.75M3 14.25h10");

/** His figures, one quiet line: "Proj 49.5 · Min 36.0". Pure. */
const valOf = (p) => (typeof p.value === "number" ? p.value : valuePer1k(p.projection, p.salary)); // the Player list's Val (card-row.js valueOf), two decimals; never 0 when missing (G20)
const figsHtml = (p) =>
  `<div class="cc-figs"><span>Proj <b>${f1(p.projection)}</b></span><span>Min <b>${wholeText(p.minutes) ?? "—"}</b></span><span title="Value: projected points per $1K of salary">Val <b>${isNum(valOf(p)) ? valOf(p).toFixed(2) : "—"}</b></span></div>`;
/** The team chip (Adam 2:03 PM 12-08): his team's logo and abbreviation. Pure. */
export const teamChip = (p) =>
  `<span class="cc-tm" title="${esc(p.team)}">${logo(p.team)}<b>${esc(p.team ?? "?")}</b></span>`;
const own0 = (v) => (isNum(v) ? String(Math.round(v)) : "—");
/** His projected ownership, one small line (Adam 12:15-12:16 PM 12-08): "Own 34% · AB 28 · TG 41", Comb% then AB% and TG% side by side. Shown only: never a factor in the cash ranks. Pure. */
export const ownHtml = (p, tail = "") => {
  // tail: freshHtml, the new score under its setting; with none the line is exactly as before
  const title = `Projected ownership, shown only (never part of the cash score): Comb% ${isNum(p.proj_own) ? `${p.proj_own.toFixed(1)}%` : "none"}, AB% ${isNum(p.solo_own) ? `${p.solo_own.toFixed(1)}%` : "none"}, TG% ${isNum(p.tg_own) ? `${p.tg_own.toFixed(1)}%` : "none"}`;
  // Adam 5:49 PM 12-14: his ownership reads at a glance, an accent chip (cash.css .cc-ow) in its own line, the AB and TG figures staying quiet
  const text = `<span class="cc-ow">Own <b>${own0(p.proj_own)}${isNum(p.proj_own) ? "%" : ""}</b></span> · AB ${own0(p.solo_own)} · TG ${own0(p.tg_own)}`;
  return tail
    ? `<div class="cc-own"><span title="${title}">${text}</span>${tail}</div>`
    : `<div class="cc-own" title="${title}">${text}</div>`;
};
/** The new cash score beside the share (Adam 12-10, board/cash-score.js), only when the server's setting is "new" or "compare": "New 9.4 #12", #12 his rank in the order not shown (under
 *  "new" his rank by the share, under "compare" by the new score: said on hover, the line kept short so a narrow card never cuts it); its parts on hover. "" under "share": the card as before. Pure. */
export const freshHtml = (r, mode) =>
  r.fresh
    ? ` · <span class="cc-new" title="${esc(`${partsWords(r.fresh)}. #${r.altRank ?? "—"}: his rank by ${mode === "new" ? "the share of near-optimal lineups" : "the new score"}. ${SCORE_WORDS}`)}">New <b>${isNum(r.fresh.score) ? r.fresh.score.toFixed(1) : "—"}</b> #${r.altRank ?? "—"}</span>`
    : "";
/** A Questionable man's odds of playing and why, its own slot above the notes (q-odds.js), the count behind it on hover; "" for any other man, whose card has no such slot. Pure. */
export const oddsHtml = (odds) =>
  odds ? `<div class="cc-q" title="${esc(oddsHover(odds))}">${esc(oddsLine(odds))}</div>` : "";
/** Where he sits on the page, one muted line: his column and number (a lock's L tag first), his overall rank, his game and tip. Pure. */
const metaHtml = (e, p, x, tail = "") =>
  `<div class="cc-meta">${e.lockNo ? `<b class="cc-l" title="${esc(lockWords(x.mode ?? CASH_SCORE))}">L${e.lockNo}</b>` : ""}${rankHtml(e)}<span class="cc-ovr" title="#${e.r.rank} overall">#${e.r.rank}<span class="cc-ovw"> overall</span></span><span class="cc-game">${esc(p.oppText ?? "")}${p.tip ? ` ${esc(x.when(p.tip) ?? "")}` : ""}</span>${tail}</div>`; // his team is the team chip's (Adam 2:03 PM 12-08); tail: the count, at the line's end
/** His name as a column card shows it, never cut (the design pass 12-08): whole up to NAME_FIT characters, else "N. Last", else his last name alone; the whole name on hover. Pure. */
export const NAME_FIT = 17;
export function shortName(name) {
  const s = String(name ?? "");
  if (s.length <= NAME_FIT) return s;
  const words = s.split(" ").filter(Boolean),
    lastName = words.slice(1).join(" ") || s,
    initial = `${words[0]?.[0] ?? ""}. ${lastName}`;
  return initial.length <= NAME_FIT + 1 ? initial : lastName;
}
/** The characters of a name that fit a column card beside "Q 70%", and beside a Q alone. */
const Q_FIT = 11,
  Q_ALONE_FIT = 15;
/**
 * A Questionable man's name beside his badge, never cut: { name, pct }. His name whole, as "N. Last", as his last name, or with a double name's second half as its letter ("Gilgeous-A."), the first
 * that fits beside the Q and his odds; when none does, or another chip stands there too, the badge is the Q alone (the odds are in the line below) and the name takes the room. Pure.
 */
export function nameByQ(p, pct) {
  const s = String(p.name ?? ""),
    words = s.split(" ").filter(Boolean),
    last = words.slice(1).join(" ") || s;
  const forms = [s, `${words[0]?.[0] ?? ""}. ${last}`, last, last.replace(/-(\S)\S*$/, "-$1.")];
  const fit = (n) => forms.find((f) => f.length <= n),
    crowded = p.his === "in" || Boolean(p.ours?.mr) || Boolean(p.min_failed);
  if (!crowded && pct && fit(Q_FIT)) return { name: fit(Q_FIT), pct };
  return { name: fit(crowded ? Q_FIT : Q_ALONE_FIT) ?? forms.at(-1), pct: "" };
}
/** A lock card's one-line why: his most significant note, else, under the new score's lock (question C-11), the position he leads and by how much, else that he starts and how many of the
 *  near-optimal lineups he is in (issue C-6: a lock is in 90% or more, not always all). Pure. */
export const whyWords = (notes, r, n) =>
  notes.length
    ? noteText(notes.slice(0, 1))
    : r.lockLead
      ? `Starter, best new score at ${r.lockLead.pos} by ${r.lockLead.gap.toFixed(1)} points`
      : `Starter in ${r.k} of ${n ?? r.k} near-optimal lineups`;

/**
 * One card (the design pass, Adam 12-08: "better but not amazing"): his face leads, his name large beside it with his position, Bench and salary as chips under it, and one big number, his share,
 * with its count under it; then one muted line of where he sits and his game, one quiet line of figures, at most two lines of notes, and a footer of quiet icons. A lock's card (feat) is the
 * feature: a larger face, his name, the one-line why in place of the notes. e: the placement entry ({ r, pos, lockNo, posNo }); x: { lock, ex (Sets), colourOf, when, inj(id), wi (the layer's
 * changes), pick (the id whose If start list is open), moved (Set), five(p), n (tonight's near-optimal lineups), head(p) (his headshot's address or null), feat }. Pure.
 */
export function cardHtml(e, notes, x) {
  const r = e.r,
    p = r.p,
    id = esc(p.dk_id),
    c = x.colourOf(p.team),
    lk = x.lock.has(p.dk_id),
    ex = x.ex.has(p.dk_id),
    corner = cornerWords(r, x.n ?? null);
  const outOn = x.wi.some((w) => w.kind === "out" && w.id === String(p.dk_id)),
    startOn = x.wi.some((w) => w.kind === "start" && w.id === String(p.dk_id));
  const ic = (cls, on, data, label, svg, extra = "") =>
    `<button class="cc-ic ${cls}${on ? " on" : ""}" ${data} aria-pressed="${on}"${extra} title="${esc(label)}" aria-label="${esc(label)}: ${esc(p.name)}">${svg}</button>`;
  const start =
    p.role_tonight === "starter" && !startOn
      ? ""
      : ic(
          "st",
          startOn,
          `data-wistart="${id}"`,
          startOn ? "Take this what-if off" : "If start: what if he starts (pick whom he starts for)",
          ICON_START,
          ` aria-expanded="${x.pick === String(p.dk_id)}"`,
        );
  const text = noteText(notes),
    why = x.feat ? whyWords(notes, r, x.n) : null,
    byQ = r.question ? nameByQ(p, oddsPct(r.question.odds)) : null;
  const big = `<span class="cc-score" title="${(x.mode ?? CASH_SCORE) === "new" ? "His share of tonight's near-optimal Cash lineups (one part of the new score that ranks him)" : "Cash score: the share of tonight's near-optimal Cash lineups he is in"}">${sharePct(r.score)}</span>`;
  const count = `<small class="cc-of" title="${esc(corner)}">${r.score === null || x.n == null ? "…" : `${r.k}/${x.n}`}</small>`;
  return (
    `<article class="cc${r.lock ? " lock" : ""}${r.question?.odds ? " q" : ""}${x.feat ? " feat" : ""}${lk ? " locked" : ""}${ex ? " excl" : ""}${x.moved.has(p.dk_id) ? " moved" : ""}" data-row="${id}" style="--t1:${c.t1};--t2:${c.t2};--h:${r.score === null ? 0 : Math.round(r.score * 100) / 100}">` +
    `<div class="cc-top">${faceHtml(p, x.head?.(p) ?? null)}<div class="cc-nm">${x.feat && e.lockNo ? `<b class="cc-lb" title="${esc(`Lock ${e.lockNo} tonight. ${lockWords(x.mode ?? CASH_SCORE)}`)}">L${e.lockNo}</b>` : ""}<button class="name" data-dk-id="${id}" title="${esc(p.name)}">${esc(x.feat ? p.name : (byQ?.name ?? shortName(p.name)))}</button>${questionBadge(p, x.inj(p.dk_id), r, byQ?.pct)}</div>${big}` +
    `<div class="cc-id"><span class="pos cc-pos">${esc((p.positions ?? []).join("/") || "—")}</span>${teamChip(p)}${benchChip(p)}<span class="cc-sal">${Number.isInteger(p.salary) ? money(p.salary) : "—"}</span></div></div>` +
    `<div class="cc-bar" title="${esc(corner)}"><i style="width:${r.score === null ? 0 : Math.round(r.score * 1000) / 10}%"></i></div>` + // his share as a bar (Adam 12:11 PM 12-08: visual help in the freed space)
    metaHtml(e, p, x, count) +
    figsHtml(p) +
    ownHtml(p, freshHtml(r, x.mode)) +
    oddsHtml(r.question?.odds) +
    (x.feat
      ? `<div class="cc-why" title="${esc(text || why)}">${notes.length ? noteHtml(notes[0]) : esc(why)}</div>`
      : `<div class="cc-notes">${notes.length ? `<div class="cc-nt" tabindex="0" title="${esc(text)}">${notes.map(noteHtml).join('<span class="cc-sep">; </span>')}</div>` : ""}</div>`) +
    `<div class="cc-ft">${ic("out", outOn, `data-wiout="${id}"`, outOn ? "Take this what-if off" : "If out: what if he sits (his team's minutes and projections rework, a what-if only)", ICON_OUT)}${start}<span class="grow"></span>` +
    `<span class="cc-ctl"><button class="cc-ic lk${lk ? " on" : ""}" data-lock="${id}" title="Lock (the open mode's)" aria-label="Lock ${esc(p.name)}">${ICON.lock}</button><button class="cc-ic ex${ex ? " on" : ""}" data-excl="${id}" title="Exclude (the open mode's)" aria-label="Exclude ${esc(p.name)}">${ICON.x}</button></span></div>` +
    (x.pick === String(p.dk_id) ? pickHtml(p, x.five(p)) : "") +
    `</article>`
  );
}

/** The If start list over the card's foot: his team's five as the board has them, his own positions first; Cancel. */
function pickHtml(p, five) {
  const men = five
    .map(
      (q) =>
        `<button class="wi-b" data-wipick="${esc(p.dk_id)}" data-for="${esc(q.dk_id)}">${esc(q.name)} <small>${esc((q.positions ?? []).join("/"))}</small></button>`,
    )
    .join("");
  return `<div class="cc-pick" role="group" aria-label="${esc(p.name)} starts for"><span class="cc-pickq">Starts for</span>${men || `<span class="cc-n">no five on the board for ${esc(p.team)}</span>`}<button class="wi-b ghost" data-wicancel="1">Cancel</button></div>`;
}

/**
 * One position column: its head (the position, how many are shown of how many, Show all or Show fewer), then its cards. entries: the column's placement entries, locks first; keep(e): whether the
 * view's filters keep him; open: the whole column shown; card(e): his card's html. Pure.
 */
export function columnHtml(pos, entries, { keep = () => true, open = false, card }) {
  // a lock is one slim line at the top (his card is in the Locks strip: Adam 3:56 PM 12-07); the plays show COLUMN_TOP, then Show all
  const kept = entries.filter((e) => keep(e)),
    locks = kept.filter((e) => e.lockNo),
    plays = kept.filter((e) => !e.lockNo);
  const shown = [...locks, ...(open ? plays : plays.slice(0, COLUMN_TOP))];
  const more =
    plays.length > COLUMN_TOP
      ? `<button class="cv-all" data-cvall="${esc(pos)}" aria-expanded="${open}">${open ? "Show fewer" : `Show all ${plays.length}`}</button>`
      : "";
  const body = shown.map((e) => (e.lockNo ? lockRowHtml(e) : card(e))).join("");
  return `<section class="cv-col" aria-label="${esc(pos)}"><div class="cv-ph"><b>${esc(pos)}</b><span class="cv-cnt">${shown.length - locks.length} of ${plays.length}</span><span class="grow"></span>${more}</div>${body || `<div class="cv-none">No ${esc(pos)} ranked</div>`}</section>`;
}

/** A lock in his position column: one slim line ("L1 Jalen Smith · lock"), his name opening his panel. Pure. */
export const lockRowHtml = (e) =>
  `<div class="cv-lockrow"><b>${esc(e.pos)} ${e.posNo}</b><button class="name" data-dk-id="${esc(e.r.p.dk_id)}">${esc(e.r.p.name)}</button><span>· L${e.lockNo} lock</span></div>`; // the locks count in their column (Adam 11:25 AM 12-08)

/** The Locks strip above the columns (Adam 3:56 PM 12-07): each lock a larger card in the lock treatment; with none, one quiet line; the rule in use on the head's hover (question C-11). card(e):
 *  his featured card; mode: the cash score setting (cashRanks' mode). Pure. */
export function locksStripHtml(entries, card, { any = entries.length > 0, mode = CASH_SCORE } = {}) {
  // any: the night has a lock the view's filters hide, or the lineups are not in yet (then nothing is said here)
  if (!entries.length) return any ? "" : `<div class="cv-nolock">${esc(noLockWords(mode))}</div>`;
  return `<section class="cv-locks" aria-label="Tonight's locks"><div class="cv-lh" title="${esc(lockWords(mode))}"><b>Locks</b><span class="cv-cnt">${entries.length} tonight</span></div><div class="cv-lgrid">${entries.map(card).join("")}</div></section>`;
}

/** The men the what-if sits: one line above the columns, each with his If out to take it off. Pure. */
export const satHtml = (sat) =>
  sat.length
    ? `<div class="cv-sat"><span>Sitting in your what-if:</span>${sat.map((p) => `<button class="wi-b on" data-wiout="${esc(p.dk_id)}" aria-pressed="true" title="Take this what-if off">${esc(p.name)} · If out</button>`).join("")}</div>`
    : "";

const men = (n) => `${n} m${n === 1 ? "an" : "en"}`;
/** The men a foot line counts, each named (G62: every board man is ranked or named with why; 12-07's record only counted them): ": A 14.8, B 14.2", "" with none. Pure. */
const nameList = (list, word) => (list?.length ? `: ${list.map(word).join(", ")}` : "");
// what a source not read costs, said the same way for each: a Questionable man with no Q can also take a lock
const NO_Q = "may show no Q and could be tagged a lock";
/** Where the Questionable and Doubtful words came from, and what could not be read (G62; code review 12-07, R1): lines for the foot and the record at lock. The news gives both words; the NBA
 *  report here gives only its Questionables. report: the slate's nba_report; news: the Player list's news state ({ failed, stale, why, ageMin } or null); site: the public site, which cannot read
 *  the report itself; tagLog: the slate's q_log ({ problem }: why the times men were tagged could not all be read). Pure. */
export function sourceLines(report, news, { site = false, tagLog = null } = {}) {
  const out = [];
  if (tagLog?.problem)
    out.push(
      `When men were tagged Questionable is not all known (the NBA report's change log: ${tagLog.problem}), so some odds of playing are not shown.`,
    );
  if (!report)
    out.push(
      site
        ? `The public site cannot read the NBA injury report, and this slate was published without its Questionables, so a man it has as Questionable ${NO_Q}.`
        : `The NBA injury report's Questionables were not read with this board, so a man it has as Questionable ${NO_Q}.`,
    );
  else if (!report.read)
    out.push(
      `NBA injury report not read (${report.why ?? "no reason given"}), so a man it has as Questionable ${NO_Q}.`,
    );
  else if (report.q_unmatched)
    out.push(
      `${report.q_unmatched} Questionable row${report.q_unmatched === 1 ? "" : "s"} on the NBA injury report match${report.q_unmatched === 1 ? "es" : ""} no man on the board: ${(report.q_unmatched_names ?? []).join(", ")}.`,
    );
  if (news?.failed)
    out.push(
      `Lineup news could not be read (${news.why ?? "no reason given"}), so no man is left out by its Doubtful, and a man it has as Questionable ${NO_Q}.`,
    );
  else if (news?.stale)
    out.push(
      `Lineup news is ${Number.isFinite(news.ageMin) ? `${news.ageMin} minutes` : "too"} old to use, so no man is left out by its Doubtful, and a man it has as Questionable ${NO_Q}.`,
    );
  return out;
}

const pts = (v) => (isNum(v) ? v.toFixed(1) : "—");
/** Tonight's lock figures for the foot: how many near-optimal lineups and how many locks, and the men who meet the lock rule's bar but are not locks (Questionable, a bench man, a minutes limit, past the cap
 *  of 4): under the share's rule the men in 90% or more of the lineups (issue C-6), under the new score's the men with the best score at a position by LOCK_GAP or more (question C-11). Pure. */
export function lockTonight(res) {
  const nr = res.near,
    locks = res.rows.filter((r) => r.lock).length,
    score = (res.locks?.rule ?? lockRuleOf(res.mode)) === "score";
  if (!nr || nr.error) return "";
  const why = (r) =>
    r.question
      ? "Questionable"
      : r.parts.role !== "starter"
        ? "not a starter"
        : r.parts.limit
          ? "minutes limit"
          : `past the ${res.locks?.all?.ids?.length ?? 0} with higher ${score ? "scores" : "projections"}`;
  const lead = new Set((res.locks?.all?.leaders ?? []).map((l) => l.id));
  const not = res.rows
    .filter((r) => !r.lock && (score ? lead.has(String(r.p.dk_id)) : nr.n > 0 && r.k >= lockNeed(nr.n)))
    .map((r) => `${r.p.name} (${why(r)})`);
  const bar = score ? `Best new score at a position by ${LOCK_GAP} or more` : "In 90% or more";
  return ` Tonight: ${nr.n} near-optimal lineup${nr.n === 1 ? "" : "s"}, ${locks ? `${locks} lock${locks === 1 ? "" : "s"}` : "no locks"}.${not.length ? ` ${bar} but not a lock: ${not.join(", ")}.` : ""}`;
}

/** The score's line for the foot: what the share is, tonight's bar and count, the cap, and a search that stopped short. Pure. */
export function scoreWords(res, { shareError = null } = {}) {
  const nr = res.near,
    P = (v) => `${+(v * 100).toFixed(2)}%`,
    pct = nr?.pct != null ? P(nr.pct) : "the night's band";
  // Adam 12:21 PM 12-08: the band by slate size, said from the answer's own table (lineup/near-optimal.js BANDS: [{ games (at least), pct }] widest last)
  const B = Array.isArray(nr?.bands) ? nr.bands : [],
    rule = B.length
      ? ` (${B.map((b, i) => (i === B.length - 1 ? `${P(b.pct)} on fewer games` : `${P(b.pct)} on ${b.games}${i ? `-${B[i - 1].games - 1}` : " or more"} games`)).join(", ")})`
      : "";
  const base = `Score: the share of tonight's near-optimal Cash lineups he is in: every distinct lineup within the night's band of the best lineup's projected total${rule}, from the app's Cash optimizer on the board's projections (Questionable men in, Doubtful men left out), at most ${(nr?.cap ?? 1000).toLocaleString("en-US")} of them. A Questionable man's odds of playing are shown only: they never change his score or his rank.`;
  if (shareError)
    return {
      text: `${base} They could not be worked out (${shareError}), so no man has a score and there are no locks.`,
      bad: true,
    };
  if (!nr) return { text: `${base} Working them out for this board.`, bad: false };
  if (nr.error) return { text: `${base} None could be made: ${nr.error}`, bad: true };
  const tonight = ` Tonight: band ${pct}${Number.isInteger(nr.games) ? ` (${nr.games} game${nr.games === 1 ? "" : "s"})` : ""}, best ${pts(nr.best)}, bar ${pts(nr.floor)}, ${nr.n} lineup${nr.n === 1 ? "" : "s"}${nr.capped ? ` (the cap: more reached the bar, the best ${nr.n} kept)` : ""}.`;
  return {
    text: base + tonight + (nr.proven ? "" : " The search stopped at its step limit, so the count may be short."),
    bad: !nr.proven,
  };
}

/** The new score's foot line under its setting (Adam 12-10; ours read, 12-11): which order the cards are in, the score's words, and the men whose new score read his own projection, TwoGun's
 *  (ours missing) or none (G62). "" under "share". Pure. */
export function freshFoot(res) {
  if (!res.mode || res.mode === "share") return "";
  const c = res.scoreRead ?? {},
    other = [
      c.typed ? `${men(c.typed)} read your own projection or minutes` : "",
      c.twogun ? `${men(c.twogun)} with no projection of ours read TwoGun's` : "",
      c.none ? `${men(c.none)} with no projection at all, so no new score` : "",
    ].filter(Boolean);
  return `${res.mode === "new" ? "Ranked by the new score." : "Ranked by the share; the new score shown beside it (a test setting)."} ${SCORE_WORDS}${other.length ? ` ${other.join("; ")}.` : ""}`;
}

/** The foot's lines (G64): the lock's definition with tonight's count, the score in one line, the placing, who is left out and why, every man not ranked, and each read that failed. Pure. */
export function footHtml(
  res,
  {
    problems = [],
    report = null,
    news = null,
    site = false,
    tagLog = null,
    unplaced = 0,
    shareError = null,
    noHead = 0,
  } = {},
) {
  // noHead: ranked men with no NBA id for a headshot (G62)
  const by = (why) => res.left.filter((l) => l.why === why);
  const named = (why, label) =>
    by(why).length
      ? `<div>${esc(label)}: ${by(why)
          .map((l) => `${esc(l.name)} (${esc(l.team)}, ${esc(l.src)})`)
          .join(", ")}</div>`
      : "";
  const line = (cls, t) => `<div${cls ? ` class="${cls}"` : ""}>${esc(t)}</div>`,
    sc = scoreWords(res, { shareError });
  return (
    `<div class="cv-foot">${line("", lockWords(res.mode) + lockTonight(res))}${line(sc.bad ? "bad" : "", sc.text)}${freshFoot(res) ? line("", freshFoot(res)) : ""}` +
    line(
      "",
      "Each man shows once, at the eligible position where he ranks best; locks are spread across positions as a lineup would use them.",
    ) +
    `${named("Doubtful", "Doubtful, left out")}${named("a figure missing", "Not ranked, a figure missing")}` +
    `${res.under ? line("", `${men(res.under)} projected under ${MIN_MINUTES} minutes not ranked${nameList(res.underMen, (m) => `${m.name} ${wholeText(m.minutes) ?? "—"}`)}.`) : ""}${res.unknownPlay ? line("", `${men(res.unknownPlay)} not ranked: whether they play is not known${res.unknownMen?.length ? ` for ${res.unknownMen.map((m) => `${m.name} (${m.team})`).join(", ")}` : ""}.`) : ""}` +
    `${res.outMen?.length ? line("", `${men(res.outMen.length)} Out, not ranked${nameList(res.outMen, (m) => `${m.name} (${m.team})`)}.`) : ""}${unplaced ? line("bad", `${men(unplaced)} with none of PG, SG, SF, PF or C not shown in a column.`) : ""}${noHead ? line("", `${men(noHead)} ${noHead === 1 ? "has" : "have"} no headshot (no NBA id), logo shown.`) : ""}` +
    `${sourceLines(report, news, { site, tagLog })
      .map((t) => line("bad", t))
      .join("")}${problems.length ? line("bad", `What-if not worked: ${problems.join("; ")}`) : ""}</div>`
  );
}
