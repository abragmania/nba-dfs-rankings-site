// The Lineups tab's drawing: the summary cells, the lineup cards, the compare, the build head, the view model and the whole tab html, moved out of lineups-tab.js.
import { esc, money, isoToEastern, nameOpen, slateRefMs, shortTime } from "./board-util.js?v=f5ff2374622e";
import { SLOTS } from "./slots.js?v=f5ff2374622e";
import { OUT_WHY } from "./figures.js?v=f5ff2374622e";
import { starterChipHtml } from "./board-marks.js?v=f5ff2374622e";
import { cardRowHtml, capLine, lineupTag, isOutNow, gameStampHtml } from "./card-row.js?v=f5ff2374622e";
import { chipStacks, gameCountOf } from "./corr.js?v=f5ff2374622e";
import {
  exposureRows,
  exposureHtml,
  starredCounts,
  starStripHtml,
  setKey,
  savedKey,
  savedKeys,
  builtFigures,
} from "./lineups-list.js?v=f5ff2374622e";
import { swapButtonHtml, swapPanelHtml, swapOptions, lineupStarted, swapContext } from "./swap-list.js?v=f5ff2374622e";
import { buildMessage } from "./build-progress.js?v=f5ff2374622e";
import { compareHtml, freshCompare } from "./lineups-compare.js?v=f5ff2374622e";
import { NAME_MAX, savedLetterOf, TAG_MAX } from "./saved-panel.js?v=f5ff2374622e";
import { HINT } from "./cell-editor.js?v=f5ff2374622e";
import { byIdInMode } from "./mode-rows.js?v=f5ff2374622e";
import { builtOnOf, cardSeat, heldOf, lateSavedKeys, isSavedLate } from "./recent-builds.js?v=f5ff2374622e";
import { nowTotal, oldLine, stateHtml, timesText } from "./build-stamps.js?v=f5ff2374622e";
import { lateHeldText } from "./late-optimize.js?v=f5ff2374622e";
import { liveMenOf, madeText } from "./out-flags.js?v=f5ff2374622e";
import { boostLineHtml } from "./logic-screen.js?v=f5ff2374622e";
import {
  sortsFor,
  sortInForce,
  sortArrow,
  spotNames,
  heldSpots,
  savedLabel,
  outNamesOfCtx,
  badTag,
  spotChipHtml,
  bySpot,
  stampET,
  entriesOf,
  spotOf,
  viewOf,
  prep,
  cardsToDraw,
  CARD_CAP,
  sortEntries,
  filterEntries,
  range,
  KINDS,
  resolveKind,
  emptyKindLine,
  tagOf as labelTagOf, // a saved lineup's label; `tagOf` in this file is a card's status tag function
  tagsOf,
  byTag,
  pickedOf,
} from "./lineups-tab.js?v=f5ff2374622e";

/** The word a lineup carries for its mode: Cash, GPP, or Late for a Late Optimize lineup (a built one from a Late run, a saved one saved from one). */
export const modeLabel = (e) =>
  e.kind === "build" ? (e.b?.mode === "Late" ? "Late" : e.mode) : e.late ? "Late" : e.mode;

/** The kind a lineup is listed under (the switch on the tab): Cash, GPP or Late; a saved lineup of no known mode is "Other", never dropped. */
export const kindOf = (e) => (KINDS.includes(modeLabel(e)) ? modeLabel(e) : "Other");
/** How many of a list each kind holds: { Cash, GPP, Late, Other }. */
export const kindCounts = (list) =>
  Object.fromEntries(KINDS.map((k) => [k, list.filter((e) => kindOf(e) === k).length]));

export { lateSavedKeys } from "./recent-builds.js?v=f5ff2374622e"; // moved there with isSavedLate (file split at a seam, 12-15)

/**
 * Whether a built card reads "Saved ✓": its mode and men are saved. A Late run's card asks more (12-15, money): the saved copy must also have its
 * slots and its Started and Lock men, else Save stays, to bring them to the copy (slate/store.js lateOnCopy). saved: the saved lineups as
 * stored. Returns entry -> true or false. Pure.
 */
export function savedTest(saved) {
  const lateKey = (mode, slots, late) =>
    JSON.stringify([mode, slots, [...(late.started ?? [])].sort(), [...(late.lock ?? [])].sort()]);
  const any = savedKeys(saved),
    late = new Set(saved.filter((l) => l.late).map((l) => lateKey(l.mode, l.slots, l.late)));
  return (e) =>
    e.b?.late
      ? late.has(
          lateKey(
            e.mode,
            e.men.map((p) => p?.dk_id),
            heldOf(e.b.late, e.ids),
          ),
        )
      : any.has(savedKey(e.mode, e.ids));
}

/**
 * What Save all will do with the built lineups shown: { n: how many saved lineups it makes or changes (the same men in two builds are one),
 * held: how many Late ones the server will leave alone, their saved copy being on a spot in other slots (store.js lateOnCopy) }. isSaved:
 * savedTest's answer. Pure.
 */
export function saveAllCount(shown, isSaved, P) {
  const copies = new Map((P.saved ?? []).map((l) => [savedKey(l.mode, l.orig ?? l.slots), l])),
    does = new Set(),
    held = new Set();
  for (const e of shown) {
    if (isSaved(e) || e.b?.failed) continue; // old lineups are saved by nothing until a build works (landmine 1, 12-15)
    const key = savedKey(e.mode, e.ids),
      copy = copies.get(key);
    const same = copy && (copy.orig ?? copy.slots).every((id, i) => id === e.men[i]?.dk_id);
    const stays = copy && !same && P.spotsReady === true && heldSpots(P.spots, copy.id).length > 0;
    (stays ? held : does).add(key);
  }
  return { n: does.size, held: held.size };
}

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
/** A man's last name for a short line: "Walter Clayton Jr." -> "Clayton". */
export const lastName = (name) => {
  const t = String(name ?? "")
    .trim()
    .split(/\s+/)
    .filter((w) => w && !SUFFIX.test(w));
  return t.length ? t[t.length - 1] : String(name ?? "").trim();
};

/** The men held by every lineup of a build that are locked on the board for its mode, in the order they were locked: "Spencer, George, Aldama, Clayton locked in every lineup".
 *  lockedIds: the locks the build kept (its rerun record); for an older build the board's now, a man still locked who is in all of its lineups read as applied; "" when none (Adam, walk-through 12-14, item 2). Pure. */
export function lockedInEveryText(b, lockedIds, nameOf) {
  const lineups = b?.lineups ?? [];
  if (!lineups.length) return "";
  const names = (lockedIds ?? [])
    .filter((id) => lineups.every((l) => l.ids.includes(id)))
    .map((id) => lastName(nameOf(id)))
    .filter(Boolean);
  return names.length ? `${names.join(", ")} locked in every lineup` : "";
}

/** The strip's cells as [label, value-or-null] for the lineups shown. */
export function summaryCells(list, { view }) {
  const n = list.length;
  const avg =
    n && list.every((e) => e.t.own != null) ? `${Math.round(list.reduce((t, e) => t + e.t.own, 0) / n)}%` : null;
  const cells = [
    ["Lineups", String(n)],
    [
      "Projection",
      range(
        list.map((e) => e.t.projection),
        (v) => v.toFixed(1),
      ),
    ],
    [
      "Salary",
      range(
        list.map((e) => e.t.salary),
        money,
      ),
    ],
    ["Lineup ownership (sum, average)", avg],
  ];
  if (view === "build") {
    const latest = Math.max(...list.map((e) => e.builtAt).filter(Number.isFinite));
    return [
      ...cells,
      ["Builds", String(new Set(list.map((e) => e.bid)).size)],
      ["Modes", [...new Set(list.map(modeLabel))].join(", ") || null],
      ["Latest", Number.isFinite(latest) ? isoToEastern(new Date(latest).toISOString()) : null],
    ];
  }
  const dates = list.map((e) => Date.parse(e.savedAt)).filter(Number.isFinite);
  const day = (ms) =>
    new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
  const modes = ["GPP", "Cash", "Late"]
    .map((m) => [m, list.filter((e) => modeLabel(e) === m).length])
    .filter(([, c]) => c)
    .map(([m, c]) => `${c} ${m}`)
    .join(", ");
  return [
    ...cells,
    [
      "Saved",
      dates.length
        ? day(Math.min(...dates)) === day(Math.max(...dates))
          ? day(dates[0])
          : `${day(Math.min(...dates))} to ${day(Math.max(...dates))}`
        : null,
    ],
    ["Modes", modes || null],
  ];
}

const summaryHtml = (cells, dash) =>
  `<div class="lt-sum">${cells.map(([l, v]) => `<div><small>${esc(l)}</small><b>${v == null ? dash(`no ${l.toLowerCase()} to show`) : esc(v)}</b></div>`).join("")}</div>`;

/** A card's column heads and what a row's dot means, on the phone and iPad only (phone.css): one a card, not a label on every man. */
/** Whether no man of a lineup has a projected ownership figure (a slate pulled before ownership is filed). Pure. */
export const noOwnership = (men) => men.every((p) => !p || p.stale || typeof p.proj_own !== "number");

const COL_HEAD = `<div class="lt-colh" aria-hidden="true"><span class="lt-dots"><span class="schip start confirmed"><span class="rl">S</span></span>starter <span class="schip bench confirmed"><span class="rl">B</span></span>bench · green confirmed, orange expected</span><span>Sal</span><span>Proj</span><span>Val</span><span>Comb%</span></div>`;

function cardHtml(
  e,
  {
    byId,
    dash,
    colourOf,
    chipWhen,
    swap,
    locked,
    savedSet,
    names,
    edit,
    spots,
    spotMenu,
    saved,
    spotWarn,
    spotsReady,
    spotText,
    tagOf,
    live,
    marks = null,
    held = null,
    sel = null,
  },
) {
  // The tick that picks this card for the bar's actions (Adam 12-23); a picked card is outlined.
  const picked = sel?.has(e.key) === true,
    tick = `<input type="checkbox" class="lt-tick" data-op="ltsel" data-k="${esc(e.key)}"${picked ? " checked" : ""} aria-label="Pick this lineup" title="Pick this lineup (Shift-click picks every card between)">`,
    pickCls = `${picked ? " picked" : ""}${noOwnership(e.men) ? " noown" : ""}`; // noown: no man has an ownership figure, so the card leaves its Comb% column off (lineups.css); the tab's foot says why
  const spotCtx = { spots, spotMenu, saved, names, warn: spotWarn, ready: spotsReady, text: spotText };
  // The off-the-board line reads the board now: a built card holds its men as built, so a man who left since is found by his live row.
  const bannerMen = liveMenOf(e, live).filter((p) => !(p?.stale && tagOf(e.kind, p) === "Out")), // a man gone from the rows who is Out gets his row's mark and no line
    made = madeText(e);
  const open = swap.open?.key === e.key ? swap.open.id : null;
  const stacks = e.mode === "GPP" ? chipStacks(e.men, gameCountOf(live ?? byId)) : new Map(); // game stacks are a GPP idea: a Cash lineup shows no CORR chip (Adam); none on a slate under CORR_MIN_GAMES games (Adam 1:52 PM 12-04)
  const rows = SLOTS.map((s, k) => {
    // Locked and started as the Player list marks them (tracker TO DO 6): a man locked on the board for the card's mode has a green slot and name, on a saved card too;
    // a man whose game has started is dimmed, so the men still to play stand out
    const p = e.men[k],
      lk = locked.has(p?.dk_id),
      st = p?.dk_id != null && !p.stale && swap.ctx?.started?.has(p.dk_id) === true,
      tag = tagOf(e.kind, p);
    const onBoard = (live ?? byId)?.get(p?.dk_id);
    const star = p?.dk_id != null && live?.get(p.dk_id)?.starred === true; // the star on the board now, not the one a frozen build row carried
    const isOut = tag === "Out"; // an Out man's row drops its CORR chip: his stack is gone, and his name keeps the room for the OUT tag
    return (
      cardRowHtml({
        slot: s,
        p:
          p && !p.stale
            ? { ...p, rest_b2b2nd: onBoard?.rest_b2b2nd, rest_plays_tomorrow: onBoard?.rest_plays_tomorrow }
            : p, // a build read back after a reload keeps no back-to-back flags: the board's
        dash,
        colourOf,
        lead: "logo",
        out: isOut,
        dot: isOut || !p || p.stale ? "" : starterChipHtml(marks?.(p.dk_id)?.chip),
        stamp: p && !p.stale ? gameStampHtml(p, { when: chipWhen, started: swap.ctx?.started ?? null, dash }) : "",
        cls: `lr${lk ? " locked" : ""}${st ? " started" : ""}${tag && !isOut ? " gonetag" : ""}${heldRow(p, held) ? " held" : ""}${star ? " starred" : ""}`,
        attrs:
          lk || st
            ? ` title="${[lk ? "Locked on the board" : "", st ? "His game has started" : ""].filter(Boolean).join("; ")}"`
            : "",
        note: [lk ? "locked" : "", st ? "started" : "", isOut && !p?.stale ? "" : (tag ?? "")]
          .filter(Boolean)
          .join(" · "),
        corr: isOut ? null : (stacks.get(p?.dk_id) ?? null),
        ctl: swapButtonHtml(p, e.key, swap.ctx, open, lineupStarted(e.men, swap.ctx)),
      }) +
      (open && p?.dk_id === open
        ? swapPanelHtml(
            swapOptions(e.ids, open, { ...swap.ctx, seat: cardSeat(swap.ctx.seat, e.b, e.ids) }),
            e.key,
            dash,
            chipWhen,
          )
        : "")
    );
  }).join("");
  // A built card is as built, its total and its men; under them, what the same men add up to on the board now when it is not that (landmine 3, 12-15).
  const now = e.kind === "build" ? nowTotal(e.ids, e.t?.projection, live ?? byId) : null;
  const foot =
    capLine(
      e.men.map((p) => (p?.stale ? null : p)),
      {
        dash,
        short: true,
        cash: e.mode === "Cash",
        builtOn: e.kind === "build" ? builtOnOf(e.b) : (e.l?.built_on ?? null),
      },
    ) +
    // His raises and cuts: the total the build chose this lineup on, beside the plain one above, and the rules that fired (logic-screen.js boostLineHtml).
    (e.kind === "build" ? boostLineHtml(e.b?.lineups?.[e.i]?.boost, e.t?.projection) : "") +
    (now ? `<div class="lt-nowl">On the board now: <b>${now}</b></div>` : "");
  if (e.kind === "build") {
    const isSaved = savedSet(e),
      old = Boolean(e.b?.failed), // a later build of its mode made none: readable, marked, not saved and in no file (landmine 1, 12-15)
      liveMen = e.b?.lineups?.[e.i]?.men
        ? e.ids.filter((id) => byId.has(id) && !e.b.lineups[e.i].men.some((m) => m?.dk_id === id)).length
        : 0;
    const at = `data-b="${esc(e.bid)}" data-i="${e.i}"`;
    const btns = `<button class="sm" data-op="lscard" ${at} title="Start late swap from this lineup">Late swap</button>${isSaved ? `<button class="sm on" disabled>Saved ✓</button>` : `<button class="sm" data-op="savecard" ${at}${old ? " disabled" : ""}>Save</button>`}${isSaved ? "" : `<button class="sm x" data-op="discard" ${at} title="Take this lineup off the list">Discard</button>`}`; // finding 8: a saved card has no red Discard, which read as deleting the saved lineup
    const tags =
      (old ? ` <em class="lt-oldtag" title="${esc(oldLine(e.b))}">old</em>` : "") +
      (made ? ` <em class="lt-made" title="Its salary, projection and ownership are as built">${esc(made)}</em>` : "") +
      (liveMen
        ? ` <em class="lt-now" title="The build kept no figures for them">${liveMen} ${liveMen === 1 ? "man" : "men"} at the board's figures</em>`
        : "");
    return `<div class="lc${isSaved ? " savedc" : ""}${old ? " oldc" : ""}${pickCls}"><div class="lch"><span class="lt-title">${tick}<span>Lineup ${e.n}${sameTag(e)}${tags}</span></span><span class="lcb">${btns}</span></div>${badTag(bannerMen)}${rows}${foot}</div>`;
  }
  const at = stampET(e.savedAt);
  const name = names?.[e.id],
    dflt = `Lineup ${savedLetterOf(e.l, saved)}`;
  const title =
    edit?.id === e.id
      ? `<input class="lt-name" data-svname="${esc(e.id)}" maxlength="${NAME_MAX}" value="${esc(edit.text)}" placeholder="${esc(dflt)}" aria-label="Name this lineup" autocomplete="off">`
      : `<span>${esc(name ?? dflt)}</span><button class="rn" data-op="svrename" data-id="${esc(e.id)}" title="Rename this lineup">✎</button>`;
  const btns =
    `<button class="sm" data-op="lssaved" data-id="${esc(e.id)}" title="Start late swap from this lineup">Late swap</button><button class="sm" data-op="load" data-id="${esc(e.id)}" title="Make it the working lineup">Load</button>` +
    (e.swapped
      ? `<button class="sm" data-op="savesw" data-id="${esc(e.id)}" title="Save this swapped lineup as a new saved lineup">Save</button>`
      : "") +
    `<button class="sm" data-op="ltdl" data-k="${esc(e.key)}" title="Download this lineup for DraftKings">Download</button><button class="sm x" data-op="del" data-id="${esc(e.id)}">Delete</button>`;
  const heldNow = heldSpots(spots, e.id);
  const note = e.swapped
    ? `<div class="lt-sw">Swapped on this page only; it is not saved until you press Save.${spotsReady && heldNow.length ? ` ${esc(heldNow.join(", "))} still ${heldNow.length === 1 ? "has" : "have"} the saved men, not this swap.` : ""}</div>`
    : "";
  const ill =
    e.legal === false
      ? `<div class="lt-sw ill" title="${esc((e.reasons ?? []).join(" "))}">${e.stale ? "Off this slate" : "Not legal now"}</div>`
      : "";
  // A stored Started and Lock record the server could not use (store.js readLineups) is said on the card: Late swap from it then has none (G62).
  const noHeld = e.l.late_dropped
    ? `<div class="lt-sw ill" title="${esc(e.l.late_dropped)}">Its Started and Lock men could not be read</div>`
    : "";
  const tag = labelTagOf(e),
    tagChip = tag
      ? `<button class="lt-tag" data-op="lttag" data-t="${esc(tag)}" title="Show only the lineups labelled ${esc(tag)}">${esc(tag)}</button>`
      : "";
  return `<div class="lc svc${e.swapped ? " swapped" : ""}${pickCls}"><div class="lch"><span class="lt-title">${tick}${title}</span><span class="lcb">${btns}</span></div>${edit?.id === e.id ? `<div class="lt-sw ed-hint">${HINT}</div>` : ""}${noLineHtml(e.l?.no)}<div class="lt-at"><span class="md${e.mode === "Cash" ? " cash" : ""}">${esc(modeLabel(e))}</span>${tagChip}${sameTag(e)} <span class="lt-time">${at ? `Saved ${esc(at)}` : dash("no time on this saved lineup")}</span>${spotChipHtml(e, spotCtx)}</div>${heldHtml(e)}${badTag(bannerMen)}${note}${ill}${noHeld}${COL_HEAD}${rows}${foot}</div>`;
}

/** The muted line under a saved lineup's heading naming the men its build left out by NO (Adam 4:50 PM 11-19): "NO: Boozer, Coward",
 *  stored with the saved lineup, so it stays after the NO is cleared. "" when the build had none. A built card has none: its build's line
 *  says it once (Adam 2:48 PM 12-24, idea 13). */
export const noLineHtml = (names) =>
  Array.isArray(names) && names.length
    ? `<div class="lt-no" title="Built while these men were on the NO list">NO: ${names.map(esc).join(", ")}</div>`
    : "";

/** Who a saved Late lineup was saved with as Started and as Lock, in a built Late run's words ("Started: Smart, George · Lock: Herro"), from its
 *  own record (third walkthrough 12-15); "" with none. A man swapped out on the page is not named. */
function heldHtml(e) {
  const rec = heldOf(e.l?.late, e.ids),
    name = (id) => lastName(e.men.find((p) => p?.dk_id === id)?.name) || id;
  const text = rec ? lateHeldText(rec, name) : "";
  return text
    ? `<div class="lt-held" title="Late swap from this lineup starts with these men in their slots">${esc(text)}</div>`
    : "";
}

/** "same as Cash 1" on a GPP lineup that holds exactly a Cash lineup's men. */
const sameTag = (e) =>
  e.same
    ? ` <span class="lt-same" title="This GPP lineup holds exactly the men of ${esc(e.same)}">same as ${esc(e.same)}</span>`
    : "";

/** The time a build was made, in Eastern ("5:43 PM ET"). */
export const builtAtText = (ms) =>
  (Number.isFinite(ms) ? isoToEastern(new Date(ms).toISOString()) : null) ?? "time unknown";

/** The lineups Compare is given, each with a label no other has: "Lineup 1, Cash 9:18 PM ET", and where two builds made in the same
 *  minute give the same label, the build's number (oldest build first) is added: "Lineup 1, Cash 9:18 PM ET, build 2". */
export function compareLineups(shown, P) {
  const order = [...(P.builds ?? [])]
    .sort((a, b) => (a.built_at ?? 0) - (b.built_at ?? 0) || String(a.id).localeCompare(String(b.id)))
    .map((b) => b.id);
  const base = shown.map((e) =>
    e.kind === "saved" ? savedLabel(e.l, P.svNames, P.saved) : `Lineup ${e.n}, ${e.mode} ${builtAtText(e.builtAt)}`,
  );
  const count = new Map();
  for (const n of base) count.set(n, (count.get(n) ?? 0) + 1);
  return shown.map((e, i) => ({
    key: e.key,
    name: e.kind === "build" && count.get(base[i]) > 1 ? `${base[i]}, build ${order.indexOf(e.bid) + 1}` : base[i],
    mode: e.mode,
    men: e.men,
    same: e.same,
  }));
}

/** A build's header over its cards: "Cash, 10 lineups, 5:43 PM ET" (its hover gives the time of everything it read), then what only that build
 *  knows, said once and short: "Queen locked · NO Jackson · Variance ±10%", its hover holding the whole sentences and the build's note
 *  (a build that came up short says its note whole, on its own line); how many men it skipped, and a mark when the server does not hold it;
 *  with the buttons that download it alone (the lineups shown, with their count) and remove it. Under it, state: the one line saying it is
 *  old, or what has changed since (build-stamps.js). */
function buildHeadHtml(e, { shownN, locks = "", state = "" }) {
  const b = e.b,
    at = builtAtText(e.builtAt);
  const odd = (b.skipped ?? []).filter((s) => s?.why !== OUT_WHY);
  const no = b.no?.length ? `NO ${b.no.join(", ")}` : "",
    pct = b.rerun?.settings?.variancePct;
  const facts = [locks.replace(/ locked in every lineup$/, " locked"), no, pct ? `Variance ±${pct}%` : ""]
    .filter(Boolean)
    .join(" · ");
  const hover = [
    locks &&
      (b.late
        ? `${locks}. The men in every lineup of this Late run: Started men in their spots, Lock men at any spot.`
        : `${locks}: men you had locked who are in every lineup of this build.`),
    no && `${no}: built while these men were on the NO list.`,
    b.partial ? "" : b.note,
  ]
    .filter(Boolean)
    .join(" ");
  const bits = [
    facts || hover
      ? `<span class="lt-bl" title="${esc(hover)}">${esc(facts)}${b.note && !b.partial ? ' <i class="lt-i">ⓘ</i>' : ""}</span>`
      : "",
    odd.length // men who are simply Out are no news (Adam 4:23 PM 12-17)
      ? `<span class="lt-bs" title="${esc(odd.map((s) => `${s.name ?? s.dk_id ?? "?"}${s.why ? ` (${s.why})` : ""}`).join(", "))}">${odd.length} ${odd.length === 1 ? "man" : "men"} skipped</span>`
      : "",
    b.notKept
      ? `<span class="lt-bk" title="The server did not take this build; it is here until the page is closed">not kept on the server</span>`
      : "",
  ]
    .filter(Boolean)
    .join("");
  return `<div class="lt-bh"><b title="${esc(timesText(b))}">${esc(modeLabel(e))}${e.b?.mode === "Late" ? ` (${esc(e.mode)})` : ""}, ${e.total} lineup${e.total === 1 ? "" : "s"}, ${esc(at)}</b>${bits}<button class="sm lt-bdl" data-op="bdl" data-b="${esc(e.bid)}"${shownN && !b.failed ? "" : " disabled"} title="Download only this build's lineups for DraftKings">Download (${shownN})</button><button class="sm x" data-op="bremove" data-b="${esc(e.bid)}" title="Remove this build and its ${e.total} lineups from Recently generated (saved lineups stay)">Remove build</button></div>${b.note && b.partial ? `<div class="lt-state">${esc(b.note)}</div>` : ""}${state}`;
}

/** The rows a view draws from: a build's own men over the board (builtFigures), or the board itself for the saved lineups. */
export const figuresOf = (P, c, view) =>
  view === "build"
    ? builtFigures(
        [...(P.builds ?? [])].reverse().flatMap((b) => b.lineups),
        c.byId,
      )
    : c.byId;

/** What the tab shows: the view, every lineup of it (`all`), those in the mode filter (`inMode`, which the exposure table and
 *  the strip count) and those on show after Filter by player and sort (`shown`, which the CSV and the cards follow). */
export function viewModel(P, c, seat) {
  const lists = entriesOf(P, true); // every build and every saved lineup, whatever mode the board is in (Adam, walk-through 12-14, item 1)
  const outNames = outNamesOfCtx(c);
  // A saved lineup's Late label is its own stored record (store.js `late`); only one saved before 12-15, with no record, is compared with the run on the page.
  // Read here, before the lists are counted by kind, so a saved Late lineup is counted under Late.
  const late = lateSavedKeys(P.builds);
  for (const e of lists.saved) e.late = e.l.late !== undefined ? e.l.late !== null : isSavedLate(e, late);
  // A GPP lineup that holds exactly the men of a Cash one is marked ("same as Cash 1"), never hidden: it would read as a bug otherwise. It is read over the
  // whole list of the view, so it still reads when only the GPP kind is on show.
  for (const list of [lists.build, lists.saved])
    for (const e of list) {
      if (e.mode !== "GPP") continue;
      const x = list.find((y) => y.mode === "Cash" && setKey(y.ids) === setKey(e.ids));
      if (x) e.same = x.kind === "build" ? `Cash ${x.n}` : `Cash ${savedLabel(x.l, P.svNames, P.saved)}`;
    }
  // One kind at a time (Cash, GPP or Late), never all mixed: the kind on show rules the cards, the exposure, the strip and every button.
  const kinds = { build: kindCounts(lists.build), saved: kindCounts(lists.saved) };
  const newest = lists.build.reduce((a, e) => (a == null || (e.builtAt ?? 0) > (a.builtAt ?? 0) ? e : a), null);
  const view = viewOf(P, lists),
    kind = resolveKind(P.lt.kind, view, kinds, newest ? kindOf(newest) : null);
  // A recently generated build is frozen: its cards draw the men that build answered with (builtFigures of that build alone), and
  // only a status tag reads live. Saved lineups always draw the board as it is now (Adam, 11-04).
  const own = new Map((P.builds ?? []).map((b) => [b.id, builtFigures(b.lineups, c.byId)]));
  // A Late run's lineup is seated with its Started and Lock men in their own slots (walkthrough 12-15, fault 1); a saved lineup is drawn in
  // the slots it was saved in, never re-seated (cardSeat, second walkthrough 12-15).
  const every = view === "build" ? lists.build : lists.saved;
  const all = every
    .filter((e) => kindOf(e) === kind)
    .map((e) =>
      prep(e, {
        byId: e.kind === "build" ? own.get(e.bid) : c.byId,
        seat: cardSeat(seat, e.kind === "build" ? e.b : null, e.ids),
        outNames,
        knownName: c.knownName,
      }),
    );
  // Saved lineups also go through the label filter (Adam 12-23); its buttons list the labels the kind holds, whatever spot is picked.
  const tags = view === "saved" ? tagsOf(all) : [];
  const inSpot = bySpot(all, P.spots, spotOf(P, view)),
    inMode = view === "saved" ? byTag(inSpot, P.lt.tag) : inSpot;
  const by = sortInForce(P.lt, kind, P.builds, view);
  const sorted = holdOrder(
    sortEntries(
      filterEntries(inMode, { q: P.lt.q, men: P.lt.men ?? [], without: P.lt.without ?? [] }, false),
      by.sort,
      by.rev,
    ),
    P.lt.hold,
  );
  // Builds stay newest first whatever the sort: the sort orders the lineups inside each build.
  const at = new Map((P.builds ?? []).map((b, i) => [b.id, i]));
  const shown = view === "build" ? [...sorted].sort((a, b) => at.get(a.bid) - at.get(b.bid)) : sorted;
  return { lists, view, kind, kinds, every: every.length, all, inMode, shown, by, tags };
}

/** The list in the order it had when a swap was opened on one of its lineups (hold: those keys in order), so the lineup being edited does not jump
 *  when a swap moves its totals (walkthrough 12-24); a lineup not in it keeps the sort, after the held ones. No hold: the list as sorted. Pure. */
export function holdOrder(list, hold) {
  if (!hold?.length) return list;
  const at = new Map(hold.map((k, i) => [k, i]));
  return [...list].sort((a, b) => (at.get(a.key) ?? Infinity) - (at.get(b.key) ?? Infinity));
}

/**
 * The bar over the cards for working on many lineups at once (Adam 12-23): Select all (the lineups on show), None and the count picked, then what can be
 * done to the picked ones: on Recently generated Save, Download and Discard; on Saved a label typed once and put on them all, Remove label, Move to top,
 * Download and Delete; and at the end the section's Discard all or Delete all. On Saved the label filter sits at its right end when any lineup has a label.
 * isSaved: savedTest's answer. Pure.
 */
export function selBarHtml({ view, shown, P, tags, isSaved }) {
  const picked = pickedOf(shown, P.lt.sel),
    n = picked.length,
    total = shown.length;
  const allOn = total > 0 && n === total,
    off = n ? "" : " disabled",
    cnt = (w) => (n ? `${w} (${n})` : w);
  const pick =
    `<label class="lt-pickall" title="Pick every lineup on show (${total})"><input type="checkbox" data-op="${allOn ? "ltselnone" : "ltselall"}"${allOn ? " checked" : ""}${total ? "" : " disabled"}> Select all ${total}</label>` +
    `<button class="sm" data-op="ltselnone"${off}>None</button><span class="lt-seln${n ? " on" : ""}">${n} picked</span>`;
  let acts;
  if (view === "build") {
    const { n: nNew } = saveAllCount(picked, isSaved, P);
    acts =
      `<button class="sm" data-op="selsave"${nNew ? "" : " disabled"} title="${n && !nNew ? "Every picked lineup is already saved" : "Save the picked lineups (the ones already saved are skipped)"}">Save${nNew ? ` (${nNew})` : ""}</button>` +
      `<button class="sm" data-op="seldl"${off} title="Download the picked lineups for DraftKings">${cnt("Download")}</button>` +
      `<button class="sm x" data-op="seldiscard"${off} title="Take the picked lineups off Recently generated (saved lineups stay)">${cnt("Discard")}</button>` +
      `<span class="lt-selsep"></span><button class="sm x" data-op="delall"${total ? "" : " disabled"} title="Take every lineup on show off Recently generated (saved lineups stay)">Discard all (${total})</button>`;
  } else {
    acts =
      `<span class="lt-tagbox"><input class="lt-tagin" data-lt="tagtext" maxlength="${TAG_MAX}" placeholder="Label" value="${esc(P.lt.tagText ?? "")}" autocomplete="off" aria-label="A label for the picked lineups"><button class="sm" data-op="seltag"${off} title="Put this label on every picked lineup (Enter does the same)">${cnt("Label")}</button></span>` +
      `<button class="sm" data-op="seluntag"${n && picked.some((e) => labelTagOf(e)) ? "" : " disabled"} title="Take the label off the picked lineups">Remove label</button>` +
      `<button class="sm" data-op="seltop"${off} title="Move the picked lineups to the top of the saved list (sorts by Order)">Move to top</button>` +
      `<button class="sm" data-op="seldl"${off} title="Download the picked lineups for DraftKings">${cnt("Download")}</button>` +
      `<button class="sm x" data-op="seldel"${off} title="Delete the picked saved lineups">${cnt("Delete")}</button>` +
      `<span class="lt-selsep"></span><button class="sm x" data-op="delall"${total ? "" : " disabled"} title="Delete every saved lineup on show">Delete all (${total})</button>`;
  }
  const on = tags.includes(P.lt.tag) || P.lt.tag === "None" ? P.lt.tag : "All";
  const filt = tags.length
    ? `<span class="lt-sort lt-tagf"><em>Label</em>${[["All", "All"], ...tags.map((t) => [t, t]), ["None", "No label"]].map(([k, l]) => `<button class="${on === k ? "on" : ""}" data-op="lttag" data-t="${esc(k)}">${esc(l)}</button>`).join("")}</span>`
    : "";
  return `<div class="lt-selbar">${pick}<span class="lt-selacts">${acts}</span>${filt}</div>`;
}

/** Compare mode (Adam, 11-11): a held man's row is dimmed so only the men who differ stand out. `held` is the dimmed set, or null when off. */
export const heldRow = (p, held) => !!(held && p?.dk_id != null && held.has(p.dk_id));

/** The filtered men as chips (each with its own ×): "Holding all of" for Filter, "Without" (red, struck) for Without; the count of
 *  lineups that pass both, and Clear all. "" with nobody filtered. */
function filterChipsHtml(men, figures, shownN, totalN, gray = null, without = []) {
  if (!men.length && !without.length) return "";
  const nm = (id) => figures.get(id)?.name ?? `DraftKings id ${id}`;
  const chip = (id, cls, title) =>
    `<span class="lt-chip${cls}">${nameOpen(nm(id), figures.get(id) ? id : null, "b")}<button data-op="menoff" data-man="${esc(id)}" title="${esc(title(nm(id)))}" aria-label="Remove from the filter">×</button></span>`;
  const held = men.length
    ? `<em>Holding all of</em>${men.map((id) => chip(id, "", (n) => `Take ${n} out of the filter`)).join("")}`
    : "";
  const out = without.length
    ? `<em class="lt-wo">Without</em>${without.map((id) => chip(id, " wo", (n) => `Show lineups with ${n} again`)).join("")}`
    : "";
  return `<div class="lt-chips${men.length ? "" : " wo-only"}">${held}${out}<span class="lt-count">${shownN} of ${totalN} lineup${totalN === 1 ? "" : "s"}</span>${gray === null || !men.length ? "" : `<button class="ol sm lt-gray${gray ? " on" : ""}" data-op="ltgray" aria-pressed="${gray}" title="${gray ? "Turn off: show the held men in normal type again" : "Gray out the men held by the filter, so only the men who differ stand out"}">Compare</button>`}<button class="ol sm lt-clear" data-op="menclear">Clear all</button></div>`;
}

/** The exposure head's count: "12 lineups", or how many of them pass the Filter and Without men. */
export function countedText(shownN, totalN, men, without) {
  if (!men.length && !without.length) return `${totalN} lineup${totalN === 1 ? "" : "s"}`;
  const hold = men.length ? `holding all ${men.length === 1 ? "of him" : `${men.length} men`}` : "";
  const none = without.length ? `without ${without.length === 1 ? "him" : `${without.length} men`}` : "";
  return `${shownN} of ${totalN} lineup${totalN === 1 ? "" : "s"} ${[hold, none].filter(Boolean).join(", ")}`;
}

/** Each card's context. A lineup of the mode on show uses `ctx`; one of the other mode swaps and marks locks with its own mode's picks and NO (review 11-20, money; Adam 11-14/11-20: Cash and
 *  GPP keep separate picks), and is drawn on its own mode's figures (thumbs and stars per mode, Adam 1:24 PM 11-20; mode-rows.js). One context per mode and kind, made once. */
function modeCtxs(ctx, { c, P, swapCtx, swapCtxOf }) {
  const made = new Map(),
    board = c.noMode ?? P.mode;
  return (e) => {
    const m = e.mode === "Cash" || e.mode === "GPP" ? e.mode : null;
    if (!m || m === board) return ctx;
    const key = `${e.kind}:${m}`;
    if (!made.has(key)) {
      const by = byIdInMode(c.byId, m),
        own = {
          live: by,
          swap: { ctx: swapCtxOf ? swapCtxOf(m) : swapCtx, open: P.swap ?? null },
          locked: new Set(c.picksOf ? c.picksOf(m).locked : c.picks.locked),
        };
      made.set(
        key,
        e.kind === "build"
          ? { ...ctx, ...own }
          : { ...ctx, ...own, byId: by, tagOf: (kind, p) => lineupTag(p, by, c.outNames) },
      );
    }
    return made.get(key);
  };
}

/**
 * One build's lineups as the Lineups tab draws them (cardHtml, the same markup and figures), for the Optimizer panel under Build on an iPad, where they stay in view after
 * Build without leaving the page (Adam 1:08 AM 12-25). b: the build; c and seat as lineupsTabHtml's. The panel's CSS shows them on an iPad only, without each card's own
 * buttons: saving, swapping and discarding stay on the Lineups tab. At most CARD_CAP cards; the rest are counted on a line that opens the tab (G62).
 */
export function builtCardsHtml(P, c, b, { dash, seat }) {
  if (!b?.lineups?.length) return "";
  const chipRef = slateRefMs(c.name) ?? Date.now();
  const chipWhen = (s) => (shortTime(s, chipRef) ?? "").replace(/ ([AP]M) ET$/, (_, ap) => ap.toLowerCase());
  const own = builtFigures(b.lineups, c.byId),
    outNames = outNamesOfCtx(c);
  const list = entriesOf(P, true)
    .build.filter((e) => e.bid === b.id)
    .map((e) => prep(e, { byId: own, seat: cardSeat(seat, e.b, e.ids), outNames, knownName: c.knownName }));
  const ctx = {
    marks: c.marks ?? null,
    byId: own,
    live: c.byId,
    tagOf: (kind, p) => lineupTag(p, c.byId, c.outNames),
    spotText: null,
    dash,
    colourOf: c.colourOf,
    chipWhen,
    swap: { ctx: swapContext(c, seat), open: null },
    locked: new Set(c.picks.locked),
    savedSet: savedTest((P.saved ?? []).filter((l) => !l.swapped)),
    names: P.svNames,
    edit: null,
    spots: P.spots ?? {},
    spotMenu: null,
    saved: P.saved ?? [],
    spotWarn: null,
    spotsReady: P.spotsReady === true,
    held: null,
    sel: null,
  };
  const more = list.length - CARD_CAP;
  return `<div class="obuilt">${list
    .slice(0, CARD_CAP)
    .map((e) => cardHtml(e, ctx))
    .join(
      "",
    )}${more > 0 ? `<button class="ol obmore" data-op="opentab">${more} more on the Lineups tab</button>` : ""}</div>`;
}

/**
 * The whole tab. P: the panel state (results, saved, lt, mode, expSort, expPos, swap, running, build, ls, svNames).
 * c: { byId, picks, picksOf?, colourOf, name }; env: { dash, seat, swapCtx (the mode on show), swapCtxOf? (mode -> that mode's, swap-list.js swapContextFor) }.
 */
export function lineupsTabHtml(P, c, { dash, seat, swapCtx, swapCtxOf = null, notes = "" }) {
  const { view, kind, kinds, every, all, inMode, shown, by, tags } = viewModel(P, c, seat);
  const chipRef = slateRefMs(c.name) ?? Date.now(); // a card's tip is Eastern, read against the slate's own date
  const chipWhen = (s) => (shortTime(s, chipRef) ?? "").replace(/ ([AP]M) ET$/, (_, ap) => ap.toLowerCase()); // "7:00 PM ET" -> "7:00pm"
  const run = P.running
    ? (() => {
        const m = buildMessage(P.build);
        return `<div class="lt-run lt-build"><span class="gomsg${m.err ? " err" : ""}">${esc(m.text)}</span>${P.build?.shown ? `<button class="ol stop" data-op="stop"${P.build.stopping ? " disabled" : ""}>Stop</button>` : ""}</div>`;
      })()
    : "";
  const savedSet = savedTest((P.saved ?? []).filter((l) => !l.swapped));
  const allKinds = (counts) => KINDS.reduce((n, k) => n + (counts?.[k] ?? 0), 0);
  const tab = (v, label, n) =>
    `<button class="${v === view ? "on" : ""}" data-op="ltview" data-v="${v}">${label} <b>${n}</b></button>`;
  // The kind switch: Cash and GPP always, Late when a Late build or saved Late lineup is there (or is on show), Other only when it holds some. Each button
  // carries the count of the list on show, so the other kind is never hidden without a word.
  const here = kinds[view],
    kindBtn = (k) =>
      `<button class="${k === kind ? "on" : ""}" data-op="ltkind" data-k="${k}" aria-pressed="${k === kind}">${k} <b>${here[k]}</b></button>`;
  const kindsOn = KINDS.filter(
    (k) => k === "Cash" || k === "GPP" || k === kind || kinds.build[k] > 0 || kinds.saved[k] > 0,
  );
  const kindSwitch = `<span class="lt-tabs lt-kinds" title="One kind of lineup at a time">${kindsOn.map(kindBtn).join("")}</span>`;
  const readErr = view === "saved" && (P.savedError || !P.savedReady);
  const showBtn = (v, label) =>
    `<button class="${(P.lt.show ?? "cards") === v ? "on" : ""}" data-op="ltshow" data-v="${v}">${label}</button>`;
  const top =
    // each list's count is every kind it holds (walkthrough 12-24: 3 saved GPP lineups read "Saved 0" while Cash was lit); the kind buttons beside say how they split
    `<div class="lt-bar"><span class="lt-tabs">${tab("build", "Recently generated", allKinds(kinds.build))}${tab("saved", "Saved", allKinds(kinds.saved))}</span>${kindSwitch}` +
    `<span class="lt-tabs lt-show" title="Cards, or every lineup side by side">${showBtn("cards", "Cards")}${showBtn("compare", "Compare")}</span>` +
    `<button type="button" class="lt-fold" data-ph-fold title="Sort, spots and Select all">More ▾</button>` +
    `<input class="search lt-q" data-lt="q" placeholder="Filter by player..." value="${esc(P.lt.q)}" autocomplete="off" aria-label="Filter lineups by player">` +
    // Compare has its own sort (every heading); the cards' sort buttons are not drawn there, so there is one set of sort controls.
    ((P.lt.show ?? "cards") === "compare"
      ? ""
      : `<span class="lt-sort"><em>Sort</em>${sortsFor(kind, view)
          .map(
            ([k, l, t]) =>
              `<button class="${by.sort === k ? "on" : ""}" data-op="ltsort" data-s="${k}" title="${esc(t)}${by.sort === k ? "; click again to reverse" : ""}">${l}${by.sort === k ? ` <i class="arr">${sortArrow(k, by.rev)}</i>` : ""}</button>`,
          )
          .join("")}</span>`) +
    (view === "saved"
      ? P.spotsReady
        ? `<span class="lt-sort lt-spotf"><em>Spot</em><span class="lt-spotbtns">${[["All", "All"], ["None", "Unassigned"], ...spotNames(P.spots).map((n) => [n, n])].map(([k, l]) => `<button class="${P.lt.spot === k ? "on" : ""}" data-op="ltspot" data-s="${esc(k)}">${esc(l)}</button>`).join("")}</span><span class="lt-spotn" aria-hidden="true"></span></span>` +
          `<span class="lt-sort lt-order"><button class="on-order" data-op="assignorder" title="Give the saved lineups shown, in this order, the GPP spots in turn (GPP #1, GPP #2 ...); Cash is left alone">Assign in order</button><label title="Also give spots that already hold a lineup, and place lineups that already hold a spot"><input type="checkbox" data-op="orderreplace"${P.lt.replace ? " checked" : ""}> Replace current</label></span>`
        : `<span class="lt-sw${P.spotsError ? " ill" : ""}">${P.spotsError ? `Could not read the spots: ${esc(P.spotsError)}. Click anywhere here to try again.` : "Reading the spots"}</span>`
      : "") +
    `</div>`;
  const nFile = shown.filter((e) => !e.b?.failed).length, // what the file will hold: the old ones are left out and counted (landmine 1, 12-15)
    allOld = shown.length > 0 && nFile === 0; // the line over them says why
  const dl = `<button class="ol lt-dl" data-op="ltcsv"${shown.length && !allOld ? "" : " disabled"} title="A plain CSV of player ids in the slots, in this order, with no entry ids. DraftKings cannot use it to change entries already entered; for that, use Export on the Entries screen.">Download player IDs only${nFile ? ` (${nFile})` : ""}</button>`;
  // Save all (Recently generated only): every lineup shown, in one save; the ones already saved are counted, not saved twice.
  const { n: nNew, held: nHeld } = view === "build" ? saveAllCount(shown, savedSet, P) : { n: 0, held: 0 };
  const saveAll =
    view === "build"
      ? `<button class="ol lt-dl lt-saveall" data-op="saveall"${nNew || nHeld ? "" : " disabled"} title="${nNew || nHeld ? `Save every lineup shown (the ones already saved are skipped)${nHeld ? `; ${nHeld} on a spot with other slots will be left as ${nHeld === 1 ? "it is" : "they are"}` : ""}` : allOld ? "These lineups are old: nothing is saved until a build works" : "Every lineup shown is already saved"}">Save all${nNew ? ` (${nNew})` : ""}</button>`
      : "";
  // No lineups: no summary box, rather than a row of empty cells.
  const strip = inMode.length ? summaryHtml(summaryCells(inMode, { view }), dash) : "";
  let body;
  // A failed read beside builds made on this page says so: the list may be missing builds the server holds.
  const readNote =
    view === "build" && P.buildsError && every
      ? `<div class="lt-sw ill">Could not read the recently generated lineups from the server: ${esc(P.buildsError)}. Builds made earlier may be missing here. Click anywhere here to try again.</div>`
      : "";
  const buildsErr = view === "build" && (P.buildsError || !P.buildsReady) && !every;
  if (readErr)
    body = `<div class="lt-empty">${P.savedError ? `Could not read the saved lineups: ${esc(P.savedError)}. Click anywhere here to try again.` : "Reading the saved lineups"}</div>`;
  else if (buildsErr)
    body = `<div class="lt-empty">${P.buildsError ? `Could not read the recently generated lineups: ${esc(P.buildsError)}. Click anywhere here to try again.` : "Reading the recently generated lineups"}</div>`;
  else if (!every)
    body = `<div class="lt-empty">${view === "build" ? "No lineups generated yet on this slate. Build from the Player list tab." : "No saved lineups for this slate yet."}</div>`;
  else if (!all.length)
    body = `<div class="lt-empty">${esc(emptyKindLine(kind, here, view === "build" ? "" : "saved "))}</div>`;
  else {
    const figures = figuresOf(P, c, view);
    // What has become of a man since: the live board decides (Adam, 11-04).
    const tagOf = (kind, p) => lineupTag(p, c.byId, c.outNames);
    // The exposure table counts the lineups shown (after the player filter), so clicking Filter on the next man narrows it further.
    const men = P.lt.men ?? [],
      without = P.lt.without ?? [];
    const grayOn = men.length > 0 && P.lt.gray === true;
    const rows = exposureRows(
      shown.map((e) => e.ids),
      figures,
    );
    const sort = P.expSort.key === "diff" ? { key: "pct", dir: -1 } : P.expSort; // the Diff column is gone (11-19): a remembered sort on it falls back to Exposure
    const ex = shown.length ? exposureHtml(rows, sort, dash, men, P.expPos, grayOn) : "";
    const ctx = {
      marks: c.marks ?? null,
      byId: figures,
      live: c.byId,
      tagOf,
      spotText: P.spotText ?? null,
      dash,
      colourOf: c.colourOf,
      chipWhen,
      swap: { ctx: swapCtx, open: P.swap ?? null },
      locked: new Set(c.picks.locked),
      savedSet,
      names: P.svNames,
      edit: P.svEdit,
      spots: P.spots ?? {},
      spotMenu: P.spotMenu ?? null,
      saved: P.saved ?? [],
      spotWarn: P.spotWarn ?? null,
      spotsReady: P.spotsReady === true,
      held: grayOn ? new Set(men) : null,
      sel: new Set(P.lt.sel ?? []),
    };
    const counted = countedText(shown.length, inMode.length, men, without);
    const nameList = (ids) => ids.map((id) => esc(figures.get(id)?.name ?? id)).join(", ");
    const none =
      men.length || without.length
        ? `<div class="lt-empty">No lineup ${[men.length ? `holds all of ${nameList(men)}` : "", without.length ? `${men.length ? "and " : ""}leaves out ${nameList(without)}` : ""].filter(Boolean).join(" ")}. <button class="ol sm lt-clear" data-op="menclear">Clear all</button></div>`
        : `<div class="lt-empty">No lineup matches this filter.</div>`;
    let lastBuild = null;
    const shownIn = new Map();
    for (const e of shown) if (e.kind === "build") shownIn.set(e.bid, (shownIn.get(e.bid) ?? 0) + 1);
    const ctxOf = modeCtxs(ctx, { c, P, swapCtx, swapCtxOf });
    const nameOf = (id) => figures.get(id)?.name ?? c.byId.get(id)?.name ?? "";
    const { draw, hidden } = cardsToDraw(shown, P.lt.all === true);
    const cards =
      draw
        .map((e) => {
          const head =
            e.kind === "build" && e.bid !== lastBuild
              ? buildHeadHtml(e, {
                  state: stateHtml(e.b, P, c, "lt-state"),
                  shownN: shownIn.get(e.bid) ?? 0,
                  // a Late run names every man it kept, Started and Lock apart, from its own record, never the board's locks (fault 3, 12-15)
                  locks: e.b?.late
                    ? lateHeldText(e.b.late, (id) => lastName(nameOf(id)) || id)
                    : lockedInEveryText(
                        e.b,
                        e.b?.rerun?.locked ?? (c.picksOf ? c.picksOf(e.mode).locked : c.picks.locked),
                        nameOf,
                      ), // the locks it was built with (its rerun record); the board's now only for a build that kept none
                })
              : "";
          lastBuild = e.bid;
          return head + cardHtml(e, ctxOf(e));
        })
        .join("") +
      (hidden
        ? `<div class="lt-more"><button class="ol" data-op="ltall" title="Draw every lineup, not only the first ${CARD_CAP} of each list">Show all ${shown.length}</button><span>${hidden} more not drawn</span></div>`
        : "");
    const chips = filterChipsHtml(
      men,
      figures,
      shown.length,
      inMode.length,
      (P.lt.show ?? "cards") === "compare" ? null : P.lt.gray === true,
      without,
    );
    if (P.lt.show === "compare") {
      // Compare lays the same filtered lineups side by side (lineups-compare.js); nothing shown says so, with Clear all in view.
      // It draws no build heading, so each build's own line stands over the tables, with its mode and time.
      const cmp = compareLineups(shown, P),
        of = [...new Map(shown.filter((e) => e.kind === "build").map((e) => [e.bid, e])).values()];
      body =
        chips +
        of
          .map((e) => [e, stateHtml(e.b, P, c, "lt-state")])
          .filter(([, line]) => line)
          .map(([e, line]) =>
            line.replace(
              'role="status">',
              `role="status"><b>${esc(modeLabel(e))}, ${esc(builtAtText(e.builtAt))}:</b> `,
            ),
          )
          .join("") +
        (shown.length
          ? compareHtml(cmp, P.cmp ?? freshCompare(), {
              dash,
              out: new Set([...c.byId.values()].filter(isOutNow).map((p) => p.dk_id)),
            })
          : `<div class="lt-body"><div class="lt-cards">${none}</div></div>`);
    } else {
      body =
        `${chips}${selBarHtml({ view, shown, P, tags, isSaved: savedSet })}<div class="lt-body"><div class="lt-ex${shown.length && shown.every((e) => noOwnership(e.men)) ? " noown" : ""}"><div class="lt-exh" title="Exposure · ${view === "build" ? "recently generated" : "saved"} · ${counted}">Exposure · ${view === "build" ? "recently generated" : "saved"} · ${counted}</div>${ex}</div>` +
        `<div class="lt-cards">${shown.length ? cards : none}</div></div>`;
    }
  }
  // The build's own notes and stale warnings sit at the foot of the tab; the spot move offer after a swapped save sits on Saved.
  const mv =
    view === "saved" && P.spotMove
      ? (() => {
          const old = P.saved.find((l) => String(l.id) === String(P.spotMove.fromId));
          return `<div class="lt-run"><span>${esc(P.spotMove.spots.join(", "))} ${P.spotMove.spots.length === 1 ? "is" : "are"} still on the old lineup${old ? ` (${esc(savedLabel(old, P.svNames, P.saved))})` : ""}.</span><button class="ol sm" data-op="spotmove">Move ${esc(P.spotMove.spots.join(", "))} to the new one</button><button class="ol sm" data-op="spotmovex">Leave ${P.spotMove.spots.length === 1 ? "it" : "them"}</button></div>`;
        })()
      : "";
  // The download sits on the summary strip's row, where the spots and filters beside the switch cannot push it.
  const ow =
    view === "saved" && P.orderWarn
      ? `<div class="spwarn lt-ordwarn"><b>${P.orderWarn.bad.length} lineup${P.orderWarn.bad.length === 1 ? "" : "s"} hold${P.orderWarn.bad.length === 1 ? "s" : ""} a man who is off the board:</b><ul>${P.orderWarn.bad.map((b) => `<li>${esc(b.label)}: ${b.names.map(esc).join(", ")}</li>`).join("")}</ul><span><button data-op="orderforce">Assign anyway</button><button data-op="orderskip">Skip those</button><button data-op="ordercancel">Cancel</button></span></div>`
      : "";
  const undo =
    view === "saved" && P.spotUndo
      ? `<div class="lt-run"><span>${esc(P.spotUndo.text)}</span><button class="ol sm" data-op="orderundo">Undo</button><button class="ol sm" data-op="orderokay">Keep</button></div>`
      : "";
  // The panel's notes and stale warnings sit at the foot of the tab; they belong to the last build made on this page in the panel's mode, not to every build below.
  // G62: a Comb% column left off the cards and the exposure table is said here, at the foot, with why
  const ownGone = shown.filter((e) => noOwnership(e.men)).length;
  const ownLine = ownGone
    ? `<div class="lt-ownnote">Comb% is left off ${ownGone} of ${shown.length} lineup${shown.length === 1 ? "" : "s"}: no projected ownership for any of their men in this pull.</div>`
    : "";
  const noted = notes
    ? `<div class="lt-notes"><em>The last ${esc(P.mode)} build made on this page:</em>${notes}</div>${ownLine}`
    : ownLine;
  const stars = starStripHtml(
    starredCounts(
      inMode.map((e) => e.ids),
      c.byId,
    ),
  ); // every starred man and how many of these lineups hold him
  // Phone and iPad under 900 px (Adam 6:15 PM 12-05): a Lineups | Exposure switch at the top; phone.css shows one of the two (hidden on the desktop).
  const lxOn = P.lx === "exposure" ? "exposure" : "lineups",
    lxBtn = (v, w) =>
      `<button type="button" class="${v === lxOn ? "on" : ""}" data-op="lxview" data-v="${v}">${w}</button>`;
  const lx = `<div class="seg lt-lx" data-lx="${lxOn}">${lxBtn("lineups", "Lineups")}${lxBtn("exposure", "Exposure")}</div>`;
  return `${run}${lx}${view === "build" ? readNote : ow + undo + mv}<div class="lt-top">${strip}<span class="lt-acts">${saveAll}${dl}</span></div>${top}${stars}${body}${view === "build" ? noted : ""}`;
}
