// The Cash ranks' cards (Adam's pick of the mock-ups, 1:19-1:59 PM 12-16): a gold stage of very big lock cards across the top; under it five position columns, each with a large heading, its locks as
// slim gold lines, the best other play as a big card and the rest as compact rows, then "N more"; a man Adam sits here is struck out at the column's foot. Pure strings, drawn by cash-view.js and
// tested in node. Every man carries the same four buttons, Lock, Exclude, In and Out (cash-temp.js): they change this screen alone, so they never use the Player list's data-lock and data-excl,
// which save. A name is fitted to its place on the page, never cut (fit-names.js reads data-fit).
import { esc, money, logo, ICON, questionBadge, wholeText } from "./board-util.js?v=3fe2aa63f6dc";
import { isNum, valuePer1k } from "./figures.js?v=3fe2aa63f6dc";
import { LOCK_WORDS, sharePct, shareWords } from "./cash-rank.js?v=3fe2aa63f6dc";
import { floorPer1k } from "./floor.js?v=3fe2aa63f6dc";
import { oddsLine, oddsHover } from "./q-odds.js?v=3fe2aa63f6dc";
import { starterChipHtml, tonightChip } from "./board-marks.js?v=3fe2aa63f6dc";
import { stepHtml } from "./min-step.js?v=3fe2aa63f6dc";

/** How many men a column shows under its locks before "N more": the big card and these many rows. With a stage above, one row fewer. */
export const SHOWN = Object.freeze({ plain: 5, stage: 4 });

const POS_WORDS = {
  PG: "Point guards",
  SG: "Shooting guards",
  SF: "Small forwards",
  PF: "Power forwards",
  C: "Centers",
};
export const ONE_OF = {
  PG: "point guard",
  SG: "shooting guard",
  SF: "small forward",
  PF: "power forward",
  C: "center",
};

/** A note as html: an injured teammate's name in the injury colour, the rest plain. Pure. */
const noteHtml = (n) =>
  n.parts.map((x) => (x.tone ? `<b class="t-${esc(x.tone)}">${esc(x.t)}</b>` : esc(x.t))).join("");
export const noteText = (notes) => notes.map((n) => n.parts.map((x) => x.t).join("")).join("; ");

/** His face (Adam 11:25 AM 12-08): the headshot over his team's logo, so a man with no headshot, or one that does not load (the page hides it), shows the logo, never a broken image. src: the image's
 *  address or null. Pure. */
export const faceHtml = (p, src) =>
  `<span class="cc-face">${logo(p.team)}${src ? `<img class="cc-hs" src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ""}</span>`;
/** The same man as a cut-out standing on the card's floor: the logo shows only when there is no headshot (cash.css). decoding sync: a redraw never blinks a face already loaded. Pure. */
export const cutHtml = (p, src) =>
  `<span class="ck-cut">${logo(p.team)}${src ? `<img class="cc-hs" src="${esc(src)}" alt="" decoding="sync">` : ""}</span>`;

const nameHtml = (p, { last = false } = {}) =>
  `<button class="ck-name" data-dk-id="${esc(p.dk_id)}" data-fit="${esc(p.name)}"${last ? " data-fit-last" : ""} title="${esc([p.name, p.team, p.oppText].filter(Boolean).join(" "))}">${esc(p.name)}</button>`;

/** His team's logo where the card shows no other one: a compact row, a lock's slim line, a man sat (a logo on every man, R72). Pure. */
const teamHtml = (p) => `<i class="ck-tl" title="${esc(p.team)}">${logo(p.team)}</i>`;

/** His DraftKings positions on the line under his name (Adam 2:53 PM 12-23: a man shown under SF may also fill SG or PF, so the column's share reads right). Pure. */
const posHtml = (p) => (p.positions?.length ? `<span class="ck-pos">${esc(p.positions.join("/"))}</span>` : "");

const valOf = (p) => (isNum(p.value) ? p.value : valuePer1k(p.projection, p.salary)); // the Player list's Val; never 0 when missing
const f1 = (v) => (isNum(v) ? v.toFixed(1) : "—");
const f2 = (v) => (isNum(v) ? v.toFixed(2) : "—");
const pct0 = (v) => (isNum(v) ? `${Math.round(v)}%` : "—");
const sal = (p) => (Number.isInteger(p.salary) ? money(p.salary) : "—");
/** His ownership on hover: shown only, never part of the score. Pure. */
export const ownTitle = (p) => {
  const one = (v) => (isNum(v) ? `${v.toFixed(1)}%` : "none");
  return `Projected ownership, shown only (never part of the cash score): Comb% ${one(p.proj_own)}, AB% ${one(p.solo_own)}, TG% ${one(p.tg_own)}`;
};
/**
 * His minutes between a minus and a plus, the Player list's own stepper (min-step.js; Adam 3:01 PM 12-23): a press sets his minutes for tonight's board through the list's one write (board.js sends a
 * press in #cashv to board-players.js stepRowMinutes), so these ranks, the best lineup, the Player list and GM Mode all follow. Off for a man with no minutes or one Out on this screen. Pure.
 */
export function minStepHtml(p) {
  // a figure this screen's Outs or In moved is not the board's, and a press steps from the board's: off, with why, so the shown number never jumps to another one
  const brought = p.whatif?.in === true,
    moved = brought || (isNum(p.whatif?.dmin) && Math.round(p.whatif.dmin) !== 0),
    title = brought
      ? "Brought in by this screen's In; set his minutes on the Optimizer tab"
      : moved
        ? "Moved by this screen's Outs; set his minutes on the Optimizer tab"
        : "His minutes tonight; a press moves them by one on the board, as on the Optimizer tab";
  return stepHtml(
    `<b class="ck-mv" title="${esc(title)}">${wholeText(p.minutes) ?? "—"}</b>`,
    p.dk_id,
    p.team,
    !isNum(p.minutes) || p.whatif?.out === true || moved,
  );
}

/** Projection, floor, value, minutes and ownership under each other's names, for the stage and the big cards. Pure. */
const figsHtml = (p) =>
  `<span><b>${f1(p.projection)}</b>proj</span><span title="${esc(p.floor_why ?? "")}"><b>${f1(p.floor)}</b>floor</span><span title="Projected points per $1K of salary"><b>${f2(valOf(p))}</b>value</span><span class="ck-mn">${minStepHtml(p)}min</span><span class="ck-own" title="${esc(ownTitle(p))}"><b>${pct0(p.proj_own)}</b>own</span>`;

/** The hover behind a man's share: his count of tonight's best lineups, his rank, and the floor for his salary that parts him from a man of the same share. n: tonight's count, null before the first answer. Pure. */
export const shareTitle = (r, n) =>
  [
    r.score === null || n === null
      ? "Tonight's near-optimal lineups are being worked out"
      : `He is ${shareWords(r.k, n)}, built on floors`,
    `#${r.rank} overall`,
    isNum(floorPer1k(r.p)) ? `${floorPer1k(r.p).toFixed(2)} floor points per $1K, which breaks a tie` : null,
  ]
    .filter(Boolean)
    .join(". ");
const shareHtml = (r, x) =>
  `<div class="ck-sh" title="${esc(shareTitle(r, x.n ?? null))}"><b>${r.score === null ? "…" : sharePct(r.score)}</b><span class="ck-of">of ${x.n > 0 ? `${x.n.toLocaleString("en-US")} ` : ""}best lineups</span></div>`;

/** The Player list's own S / B mark (Adam 3:45 PM 12-17), x.chip(id) its answer for him; with none, his role tonight, so every card has one (Adam 5:34 PM 12-25). Pure. */
const roleChip = (p, x) => starterChipHtml(x.chip?.(p.dk_id) ?? tonightChip(p));
/** A Questionable man's odds of playing and why (q-odds.js), the count behind it on hover; "" for any other man. Pure. */
export const oddsHtml = (odds) =>
  odds
    ? `<div class="ck-odds" title="${esc([oddsLine(odds), oddsHover(odds)].filter(Boolean).join(" · "))}">${esc(oddsLine(odds))}</div>`
    : ""; // the hover carries the line whole: where it is drawn on one line (an iPad) it may be cut
/** The badges at his name: Q with his odds, his minutes limit, his own In. Pure. */
const badges = (r, x) => questionBadge(r.p, x.inj(r.p.dk_id), r);

const LABEL = { lock: "Lock", excl: "Exclude", in: "In", out: "Out" };
const HOVER = {
  lock: "He must be in the lineup beside these ranks. The ranks do not move",
  excl: "No lineup on this screen uses him. Nobody's minutes move",
  in: "He is playing",
  out: "He does not play: his team's minutes and projections are worked again",
};
/** One of his buttons. Pure. */
const button = (kind, p, on) =>
  `<button class="ck-b ${kind}${on ? " on" : ""}" data-ck="${kind}" data-man="${esc(p.dk_id)}" aria-pressed="${on}" title="${HOVER[kind]} (this screen only)" aria-label="${LABEL[kind]}: ${esc(p.name)}">${kind === "lock" ? ICON.lock : ""}${LABEL[kind]}</button>`;
/** His four buttons. In is lit on a man who is simply playing, dark on a Questionable one until Adam says so; In and Out are never lit together. x.has(kind, id): what Adam has pressed. Pure. */
export function buttonsHtml(r, x) {
  const id = String(r.p.dk_id),
    out = x.has("out", id);
  return `<div class="ck-bs">${button("lock", r.p, x.has("lock", id))}${button("excl", r.p, x.has("excl", id))}<span class="ck-io">${button("in", r.p, !out && !r.question)}${button("out", r.p, out)}</span></div>`;
}

/**
 * Why a man is a lock, in plain words: { head, text }. The head is what opened his role when something did ("Lillard and Holiday out"), else his standing; the text adds what that means for him and
 * how many of the best lineups he is in. r: his row; notes: screenNotes; n: tonight's lineups. Pure.
 */
export function lockWhy(r, notes, n) {
  const role = notes.find((x) => x.kind === "key_out" || x.kind === "outs" || x.kind === "sat"),
    [lead, after] = role ? noteText([role]).split(/:\s*/) : [],
    head = lead
      ? lead.replace(/ OUT$/, " out")
      : r.rank === 1
        ? "Best play on the board"
        : "In nearly every best lineup";
  const more = after ? `${after[0].toUpperCase()}${after.slice(1)}. ` : "";
  return {
    head,
    text: `${more}In ${r.k.toLocaleString("en-US")} of ${(n ?? r.k).toLocaleString("en-US")} of tonight's best lineups.`,
  };
}

const tint = (p, x) => ` style="--c:${x.colourOf(p.team).t1}"`;
const marks = (p, x) =>
  `${x.has("lock", String(p.dk_id)) ? " held" : ""}${x.has("excl", String(p.dk_id)) ? " shut" : ""}`;

/** One lock on the stage. e: his placement entry; x: the draw's shared facts (cash-view.js). Pure. */
export function stageCardHtml(e, notes, x) {
  const { r } = e,
    p = r.p,
    why = lockWhy(r, notes, x.n),
    words = String(p.name).split(" ");
  return (
    `<article class="ck-lock${marks(p, x)}" data-ckman="${esc(p.dk_id)}"${tint(p, x)}><div class="ck-in"><span class="ck-wm">${logo(p.team)}</span>${cutHtml(p, x.head(p))}<b class="ck-tag" title="${esc(LOCK_WORDS)}">${ICON.lock}LOCK ${e.lockNo}</b><span class="ck-must">Must play</span>` +
    `<div class="ck-lb"><div class="ck-lr"><b>${sal(p)}</b>${shareHtml(r, x)}</div><div class="ck-ps">${esc((p.positions ?? []).join("/"))}${roleChip(p, x)} <span>${esc(p.team)}</span>${badges(r, x)}</div><div class="ck-first">${words.length > 1 ? esc(words[0]) : ""}</div><h2>${nameHtml(p, { last: true })}</h2>` +
    `<div class="ck-why"><b>${esc(why.head)}</b>${esc(why.text)}</div>${buttonsHtml(r, x)}<div class="ck-big">${figsHtml(p)}</div></div></div></article>`
  );
}
/** A lock on a phone (design idea B33): two lines, his name and share over his projection, salary and ownership, the whole card behind the arrow. Pure. */
export const mustHtml = (e, x) => {
  const { r } = e,
    p = r.p;
  return (
    `<article class="ck-two${marks(p, x)}" data-ckman="${esc(p.dk_id)}"${tint(p, x)}><div>${ICON.lock}${nameHtml(p)}${badges(r, x)}<b title="${esc(shareTitle(r, x.n ?? null))}">${r.score === null ? "…" : sharePct(r.score)}</b></div>` +
    `<div>${teamHtml(p)}<span><b>${f1(p.projection)}</b> proj</span><span>${sal(p)}</span><span title="${esc(ownTitle(p))}"><b>${pct0(p.proj_own)}</b> own</span></div>${wideButton(p, false)}</article>`
  );
};
/** The same lock opened: the full card, with the line that folds it again. Pure. */
export const mustOpenHtml = (e, notes, x) =>
  `<div class="ck-twoopen">${stageCardHtml(e, notes, x)}${wideButton(e.r.p, true)}</div>`;
/** The stage: one to four lock cards sharing the row; nothing at all with no locks. Pure. */
export const stageHtml = (entries, card) =>
  entries.length
    ? `<section class="ck-stage" style="--n:${entries.length}" aria-label="Tonight's locks">${entries.map(card).join("")}</section>`
    : "";

/** The best other play of a column, the big card. Pure. */
export function heroHtml(e, notes, x) {
  const { r } = e,
    p = r.p;
  return (
    `<article class="ck-hero${marks(p, x)}" data-ckman="${esc(p.dk_id)}"${tint(p, x)}><div class="ck-pic"><span class="ck-wm">${logo(p.team)}</span>${cutHtml(p, x.head(p))}<div class="ck-tags">${badges(r, x)}</div>${shareHtml(r, x)}</div>` +
    `<div class="ck-nm">${nameHtml(p)}</div><div class="ck-sub">${posHtml(p)}${roleChip(p, x)}<span class="ck-sal">${sal(p)}</span></div><div class="ck-fg">${figsHtml(p)}</div>${oddsHtml(r.question?.odds)}${notes.length ? `<div class="ck-note" title="${esc(noteText(notes))}">${noteHtml(notes[0])}</div>` : ""}${buttonsHtml(r, x)}</article>`
  );
}
/** A compact row. shutHtml: the line that folds a man of thinHtml again. Pure. */
export function rowHtml(e, notes, x, shutHtml = "") {
  const { r } = e,
    p = r.p;
  return (
    `<article class="ck-row${marks(p, x)}" data-ckman="${esc(p.dk_id)}"${tint(p, x)}><div class="ck-side">${cutHtml(p, x.head(p))}<span>${sal(p)}</span><span class="ck-own" title="${esc(ownTitle(p))}"><b>${pct0(p.proj_own)}</b> own</span></div><div class="ck-mid"><div class="ck-nm">${nameHtml(p)}</div><div class="ck-sub">${teamHtml(p)}${posHtml(p)}${roleChip(p, x)}<i class="ck-tags">${badges(r, x)}</i><strong title="${esc(shareTitle(r, x.n ?? null))}">${r.score === null ? "…" : sharePct(r.score)}</strong></div>` +
    `<div class="ck-ln"><span><b>${f1(p.projection)}</b> proj</span><span title="${esc(p.floor_why ?? "")}"><b>${f1(p.floor)}</b> floor</span><span class="ck-mn">${minStepHtml(p)}</span></div><div class="ck-bar"><i style="width:${r.score === null ? 0 : Math.round(r.score * 1000) / 10}%"></i></div>` +
    `${oddsHtml(r.question?.odds)}${notes.length ? `<div class="ck-note" title="${esc(noteText(notes))}">${noteHtml(notes[0])}</div>` : ""}${buttonsHtml(r, x)}${shutHtml}</div></article>`
  );
}
/** Whether a man is drawn as one thin line: his share of tonight's best lineups shows as 0% and Adam has not locked or excluded him here. Pure. */
export const isThin = (r, x) =>
  r.score !== null &&
  Math.round(r.score * 100) === 0 &&
  !x.has("lock", String(r.p.dk_id)) &&
  !x.has("excl", String(r.p.dk_id));
const wideButton = (p, open) =>
  `<button class="ck-wide" data-ckwide="${esc(p.dk_id)}" aria-expanded="${open}" title="${open ? "Back to one line" : "His figures and buttons"}" aria-label="${open ? "Close" : "Open"}: ${esc(p.name)}">${open ? "Close" : "▾"}</button>`;
/** A man in none of the best lineups: one thin line (design idea B11), his card behind the arrow. Pure. */
export const thinHtml = (e, x) =>
  `<div class="ck-thin" data-ckman="${esc(e.r.p.dk_id)}"${tint(e.r.p, x)}>${teamHtml(e.r.p)}${nameHtml(e.r.p)}${badges(e.r, x)}<span>${sal(e.r.p)}</span><span title="${esc(shareTitle(e.r, x.n ?? null))}">${sharePct(e.r.score)}</span>${wideButton(e.r.p, false)}</div>`;
/** The same man opened. Pure. */
export const thinOpenHtml = (e, notes, x) => rowHtml(e, notes, x, wideButton(e.r.p, true));
/** A lock in his own column: one slim gold line, his name opening his panel, his minutes stepper at its end. Pure. */
export const slimHtml = (e) =>
  `<div class="ck-slim"><b>L${e.lockNo}</b>${teamHtml(e.r.p)}${nameHtml(e.r.p)}<span>${sharePct(e.r.score)}</span>${minStepHtml(e.r.p)}</div>`;
/** A man Adam sat on this screen: struck out where he was, In bringing him back. Pure. */
export const satHtml = (p, x) =>
  `<div class="ck-sat" data-ckman="${esc(p.dk_id)}">${cutHtml(p, x.head(p))}<div><s>${nameHtml(p)}</s><small>${teamHtml(p)} Out on this screen</small></div><span class="ck-io">${button("in", p, false)}${button("out", p, true)}</span></div>`;

const headHtml = (pos) => `<header><b>${esc(pos)}</b><span>${esc(POS_WORDS[pos] ?? "")}</span></header>`;
/** A column before the shares are in: its heading alone, since men drawn now would stand in another order a moment later. Pure. */
export const quietColumnHtml = (pos) =>
  `<section class="ck-col" aria-label="${esc(POS_WORDS[pos] ?? pos)}">${headHtml(pos)}<div class="ck-none">Working out the ranks…</div></section>`;

/**
 * One position column: its heading, its locks, its best other play, the rest, the men Adam excluded here, the men he sat, then "N more". entries: the column's placement entries, locks first; keep(e):
 * whether the view's filters keep him; top: how many plays show while it is shut; open: all of them; html: { slim, hero, row, sat } each a man's markup; sat: the board rows sitting. Pure.
 */
export function columnHtml(
  pos,
  entries,
  { keep = () => true, open = false, top = SHOWN.plain, html, shut = () => false, sat = [] },
) {
  const kept = entries.filter(keep),
    plays = kept.filter((e) => !e.lockNo && !shut(e)),
    off = kept.filter((e) => !e.lockNo && shut(e)),
    shown = open ? plays : plays.slice(0, top),
    rest = plays.length - top;
  const more =
    rest > 0
      ? `<button class="ck-more" data-ckall="${esc(pos)}" aria-expanded="${open}">${open ? "Show fewer" : `${rest} more`}</button>`
      : "";
  const body =
    kept
      .filter((e) => e.lockNo)
      .map(html.slim)
      .join("") +
    shown.map((e, i) => (i ? html.row(e) : html.hero(e))).join("") +
    off.map(html.row).join("") +
    sat.map(html.sat).join("");
  return `<section class="ck-col" aria-label="${esc(POS_WORDS[pos] ?? pos)}">${headHtml(pos)}<div class="ck-list">${body || `<div class="ck-none">Nobody ranked here</div>`}</div>${more}</section>`;
}
