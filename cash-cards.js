// The Cash ranks' markup (Adam 2:17-3:41 PM 12-07; the lead's pick of position columns): pure strings, drawn by cash-view.js and tested in node. A card is one fixed size: its rank label ("L1" for
// a lock in the amber family, "SF 2" for a good play), his name, position chip and salary, his overall rank, the matchup line, three figures, his cash score with how it was built in the corner
// ("5.40 value · −12% starter risk": Adam 3:41 PM, nothing else listed there), at most two lines of notes (the full note on hover or focus) and a footer with If out, If start and the Player list's
// own lock and exclude buttons (data-lock, data-excl: board.js's one click handler). A column shows its first COLUMN_TOP cards and a Show all; a tier break is a thin divider labelled with the drop.
import { esc, money, logo, ICON, statusBadge } from "./board-util.js";
import { isNum } from "./figures.js";
import { LOCK_WORDS, NO_LOCK_WORDS, MIN_MINUTES, RISK_PULL, BASE_RISK, RISK, builtWords, dropWords } from "./cash-rank.js";
import { placeLabel, COLUMN_TOP } from "./cash-place.js";

const f1 = (v) => (isNum(v) ? v.toFixed(1) : "—");
/** A note's parts as html: injured names carry the colour (Out red, Questionable soft amber); a caution only its marker and word (never colour alone), the clause plain. */
const partHtml = (x) => (x.tone === "caution" ? `<b class="t-caution"><i class="cc-mk" aria-hidden="true">▲</i>${esc(x.t.trim())}</b> ` : x.tone ? `<b class="t-${x.tone}">${esc(x.t)}</b>` : esc(x.t));
const noteHtml = (n) => `<span class="cc-n">${n.parts.map(partHtml).join("")}</span>`;
export const noteText = (notes) => notes.map((n) => n.parts.map((x) => x.t).join("")).join("; ");
const fig = (label, v, title) => `<div class="cc-f"${title ? ` title="${esc(title)}"` : ""}><small>${label}</small><b>${v}</b></div>`;

/** The rank label: "Lock L1" or "SF 2", the small word over the large figure. Pure. */
const rankHtml = (e) => (e.lockNo ? `<span class="cc-rk" title="A lock tonight"><small>Lock</small>L${e.lockNo}</span>` : `<span class="cc-rk" title="${esc(placeLabel(e))} of the ${esc(e.pos)} column"><small>${esc(e.pos)}</small>${e.posNo}</span>`);

/** One card. e: the placement entry ({ r, pos, lockNo, posNo }); x: { lock, ex (Sets), colourOf, when, inj(id), wi (the layer's changes), pick (the id whose If start list is open), moved (Set), five(p) }. Pure. */
export function cardHtml(e, notes, x) {
  const r = e.r, p = r.p, id = esc(p.dk_id), c = x.colourOf(p.team), lk = x.lock.has(p.dk_id), ex = x.ex.has(p.dk_id);
  const outOn = x.wi.some((w) => w.kind === "out" && w.id === String(p.dk_id)), startOn = x.wi.some((w) => w.kind === "start" && w.id === String(p.dk_id));
  const start = p.role_tonight === "starter" && !startOn ? "" : `<button class="wi-b${startOn ? " on" : ""}" data-wistart="${id}" aria-pressed="${startOn}" aria-expanded="${x.pick === String(p.dk_id)}" title="${startOn ? "Take this what-if off" : "What if he starts: pick whom he starts for"}">If start</button>`;
  const text = noteText(notes);
  return `<article class="cc${r.lock ? " lock" : ""}${x.feat ? " feat" : ""}${lk ? " locked" : ""}${ex ? " excl" : ""}${x.moved.has(p.dk_id) ? " moved" : ""}" data-row="${id}" style="--t1:${c.t1};--t2:${c.t2}">`
    + `<div class="cc-h">${rankHtml(e)}${logo(p.team)}<button class="name" data-dk-id="${id}" title="${esc(p.name)}">${esc(p.name)}</button>${statusBadge(p, x.inj(p.dk_id))}<span class="grow"></span><span class="cc-score" title="Cash score: his value weighed by his bust risk">${r.score.toFixed(2)}</span></div>`
    + `<div class="cc-id"><span class="pos cc-pos">${esc((p.positions ?? []).join("/") || "—")}</span><span class="cc-sal">${Number.isInteger(p.salary) ? money(p.salary) : "—"}</span><span class="grow"></span><span class="cc-ovr">#${r.rank} overall</span></div>`
    + `<div class="cc-l2">${esc(p.team)} ${esc(p.oppText ?? "")}${p.tip ? `<span class="cc-sp"></span>${esc(x.when(p.tip) ?? "")}` : ""}</div>`
    + `<div class="cc-figs">${fig("Proj", f1(p.projection))}${fig("Min", f1(p.minutes))}${fig("Comb%", isNum(p.proj_own) ? p.proj_own.toFixed(1) : "—", "Comb%: the board's projected ownership")}</div>`
    + `<div class="cc-built">${esc(builtWords(p.value, r.parts))}</div>`
    + `<div class="cc-notes">${notes.length ? `<div class="cc-nt" tabindex="0" title="${esc(text)}">${notes.map(noteHtml).join("<span class=\"cc-sep\">; </span>")}</div>` : ""}</div>`
    + `<div class="cc-ft"><button class="wi-b${outOn ? " on" : ""}" data-wiout="${id}" aria-pressed="${outOn}" title="${outOn ? "Take this what-if off" : "What if he sits: his team's minutes and projections rework, a what-if only"}">If out</button>${start}<span class="grow"></span>`
    + `<span class="ctl"><button class="lk${lk ? " on" : ""}" data-lock="${id}" title="Lock (the open mode's)" aria-label="Lock ${esc(p.name)}">${ICON.lock}</button><button class="ex${ex ? " on" : ""}" data-excl="${id}" title="Exclude (the open mode's)" aria-label="Exclude ${esc(p.name)}">${ICON.x}</button></span></div>`
    + (x.pick === String(p.dk_id) ? pickHtml(p, x.five(p)) : "") + `</article>`;
}

/** The If start list over the card's foot: his team's five as the board has them, his own positions first; Cancel. */
function pickHtml(p, five) {
  const men = five.map((q) => `<button class="wi-b" data-wipick="${esc(p.dk_id)}" data-for="${esc(q.dk_id)}">${esc(q.name)} <small>${esc((q.positions ?? []).join("/"))}</small></button>`).join("");
  return `<div class="cc-pick" role="group" aria-label="${esc(p.name)} starts for"><span class="cc-pickq">Starts for</span>${men || `<span class="cc-n">no five on the board for ${esc(p.team)}</span>`}<button class="wi-b ghost" data-wicancel="1">Cancel</button></div>`;
}

/**
 * One position column: its head (the position, how many are shown of how many, Show all or Show fewer), then its cards with a thin divider at each tier break, labelled with the drop. entries: the
 * column's placement entries, locks first; keep(e): whether the view's filters keep him; open: the whole column shown; card(e): his card's html; breaks: the column's tier breaks. Pure.
 */
export function columnHtml(pos, entries, { keep = () => true, open = false, card, breaks = [] }) {
  // a lock is one slim line at the top (his card is in the Locks strip: Adam 3:56 PM 12-07); the plays show COLUMN_TOP, then Show all
  const kept = entries.map((e, i) => ({ e, i })).filter(({ e }) => keep(e)), locks = kept.filter(({ e }) => e.lockNo), plays = kept.filter(({ e }) => !e.lockNo);
  const shown = [...locks, ...(open ? plays : plays.slice(0, COLUMN_TOP))], at = new Map(breaks.map((b) => [b.at, b]));
  const more = plays.length > COLUMN_TOP ? `<button class="cv-all" data-cvall="${esc(pos)}" aria-expanded="${open}">${open ? "Show fewer" : `Show all ${plays.length}`}</button>` : "";
  const body = shown.map(({ e, i }, j) => `${j > 0 && at.has(i) ? `<div class="cv-tier" role="separator"><span>${esc(dropWords(at.get(i)))}</span></div>` : ""}${e.lockNo ? lockRowHtml(e) : card(e)}`).join("");
  return `<section class="cv-col" aria-label="${esc(pos)}"><div class="cv-ph"><b>${esc(pos)}</b><span class="cv-cnt">${shown.length - locks.length} of ${plays.length}</span><span class="grow"></span>${more}</div>${body || `<div class="cv-none">No ${esc(pos)} ranked</div>`}</section>`;
}

/** A lock in his position column: one slim line ("L1 Jalen Smith · lock"), his name opening his panel. Pure. */
export const lockRowHtml = (e) => `<div class="cv-lockrow"><b>L${e.lockNo}</b><button class="name" data-dk-id="${esc(e.r.p.dk_id)}">${esc(e.r.p.name)}</button><span>· lock</span></div>`;

/** The Locks strip above the columns (Adam 3:56 PM 12-07): each lock a larger card in the lock treatment; with none, one quiet line. card(e): his featured card. Pure. */
export function locksStripHtml(entries, card, { any = entries.length > 0 } = {}) { // any: the night has a lock, though the view's filters hide every one (then nothing is said here)
  if (!entries.length) return any ? "" : `<div class="cv-nolock">${esc(NO_LOCK_WORDS)}</div>`;
  return `<section class="cv-locks" aria-label="Tonight's locks"><div class="cv-lh"><b>Locks</b><span class="cv-cnt">${entries.length} tonight</span></div><div class="cv-lgrid">${entries.map(card).join("")}</div></section>`;
}

/** The men the what-if sits: one line above the columns, each with his If out to take it off. Pure. */
export const satHtml = (sat) => (sat.length ? `<div class="cv-sat"><span>Sitting in your what-if:</span>${sat.map((p) => `<button class="wi-b on" data-wiout="${esc(p.dk_id)}" aria-pressed="true" title="Take this what-if off">${esc(p.name)} · If out</button>`).join("")}</div>` : "");

const men = (n) => `${n} m${n === 1 ? "an" : "en"}`;
/** The men a foot line counts, each named (G62: every board man is ranked or named with why; 12-07's record only counted them): ": A 14.8, B 14.2", "" with none. Pure. */
const nameList = (list, word) => (list?.length ? `: ${list.map(word).join(", ")}` : "");
/** Where the Questionable and Doubtful words came from, and what could not be read (G62; code review 12-07, R1): lines for the foot and the record at lock. report: the slate's nba_report;
 *  news: the Player list's news state ({ failed, stale, why, ageMin } or null); site: the public site, which cannot read the report itself. Pure. */
export function sourceLines(report, news, { site = false } = {}) {
  const out = [];
  if (!report) out.push(site ? "The public site cannot read the NBA injury report, and this slate was published without its Questionables, so none is left out by it." : "The NBA injury report's Questionables were not read with this board, so none is left out by it.");
  else if (!report.read) out.push(`NBA injury report not read (${report.why ?? "no reason given"}), so no man is left out as its Questionable.`);
  else if (report.q_unmatched) out.push(`${report.q_unmatched} Questionable row${report.q_unmatched === 1 ? "" : "s"} on the NBA injury report match${report.q_unmatched === 1 ? "es" : ""} no man on the board: ${(report.q_unmatched_names ?? []).join(", ")}.`);
  if (news?.failed) out.push(`Lineup news could not be read (${news.why ?? "no reason given"}), so no man is left out by its Questionable or Doubtful.`);
  else if (news?.stale) out.push(`Lineup news is ${Number.isFinite(news.ageMin) ? `${news.ageMin} minutes` : "too"} old to use, so no man is left out by its Questionable or Doubtful.`);
  return out;
}

/** Tonight's lock figures for the foot: the mean step, the drop that made the first break and how many locks; or why there are none; and the men above the break who are not locks. Pure. */
export function lockTonight(res) {
  const li = res.lock ?? {}, step = li.step == null ? "none (too few men ranked)" : li.step.toFixed(3), n = res.rows.filter((r) => r.lock).length;
  const first = li.first ? `the first real drop is ${dropWords(li.first)} (${li.first.gap.toFixed(2)}) after #${li.first.at}` : "no drop is more than twice it";
  const not = (res.topNotLocks ?? []).map((r) => `${r.p.name} (${r.parts.limit ? "minutes limit" : "not a starter"})`);
  return ` Tonight: mean step ${step}; ${first}, so ${li.clear ? `${n} lock${n === 1 ? "" : "s"}` : "no locks"}.${not.length ? ` Above the drop but not a lock: ${not.join(", ")}.` : ""}`;
}

/** The foot's lines (G64): the lock's definition with tonight's bar, the score in one line, the placing, who is left out and why, every man not ranked, and each read that failed. Pure. */
export function footHtml(res, { problems = [], report = null, news = null, site = false, unplaced = 0 } = {}) {
  const by = (why) => res.left.filter((l) => l.why === why);
  const named = (why, label) => (by(why).length ? `<div>${esc(label)}: ${by(why).map((l) => `${esc(l.name)} (${esc(l.team)}, ${esc(l.src)})`).join(", ")}</div>` : "");
  const line = (cls, t) => `<div${cls ? ` class="${cls}"` : ""}>${esc(t)}</div>`, li = res.lock ?? {};
  return `<div class="cv-foot">${line("", LOCK_WORDS + lockTonight(res))}`
    + line("", `Score: value x (1 - ${RISK_PULL} x bust risk); bust risk ${Math.round(BASE_RISK * 100)}% with ${Math.round(RISK.starter * -100)} points off for a starter and ${Math.round(RISK.bench * 100)} on for a non-starter (measured on 10,036 player-games projected 25+). A divider in a column marks a drop more than twice its mean step over its top 10, as a percent of the man above.`)
    + line("", "Each man shows once, at the eligible position where he ranks best; locks are spread across positions as a lineup would use them.")
    + `${named("Questionable", "Questionable, left out")}${named("Doubtful", "Doubtful, left out")}${named("a figure missing", "Not ranked, a figure missing")}`
    + `${res.under ? line("", `${men(res.under)} projected under ${MIN_MINUTES} minutes not ranked${nameList(res.underMen, (m) => `${m.name} ${f1(m.minutes)}`)}.`) : ""}${res.unknownPlay ? line("", `${men(res.unknownPlay)} not ranked: whether they play is not known${res.unknownMen?.length ? ` for ${res.unknownMen.map((m) => `${m.name} (${m.team})`).join(", ")}` : ""}.`) : ""}`
    + `${res.outMen?.length ? line("", `${men(res.outMen.length)} Out, not ranked${nameList(res.outMen, (m) => `${m.name} (${m.team})`)}.`) : ""}${unplaced ? line("bad", `${men(unplaced)} with none of PG, SG, SF, PF or C not shown in a column.`) : ""}`
    + `${sourceLines(report, news, { site }).map((t) => line("bad", t)).join("")}${problems.length ? line("bad", `What-if not worked: ${problems.join("; ")}`) : ""}</div>`;
}
