// The Lineups tab's controller (the markup is lineups-tab.js): draws the tab into the panel's second element, and handles its
// clicks, its filter box, the swap on a built or a saved lineup, the spots and the downloads. The panel's own steps (render, the
// CSV writer, the seat, late swap, the build notes) come in as `own`, so this file never imports panel.js back.
import { keepFocus, remScale } from "./board-util.js?v=ca5eaaab3a6a";
import { PHONE_QUERY } from "./phone-model.js?v=ca5eaaab3a6a";
import { lineupRefusals, cardName } from "./card-row.js?v=ca5eaaab3a6a";
import { nameForms } from "./fit-names.js?v=ca5eaaab3a6a";
import { IPAD_QUERY } from "./columns.js?v=ca5eaaab3a6a";
import { lineupsTabHtml, builtAtText, savedLabel } from "./lineups-tab.js?v=ca5eaaab3a6a";
import { swapContext, swapContextFor, swapOptions, swapIds, useWait } from "./swap-list.js?v=ca5eaaab3a6a";
import { cardSeat, compactRow, fromRecord, mergeBuilds, latePinsOf, pinAll } from "./recent-builds.js?v=ca5eaaab3a6a";
import { byIdInMode } from "./mode-rows.js?v=ca5eaaab3a6a";
import { oldCount, oldRefusal } from "./build-stamps.js?v=ca5eaaab3a6a";
import { updateBuild } from "./lineups-send.js?v=ca5eaaab3a6a";
import { sendKeptBuilds } from "./leave-saves.js?v=ca5eaaab3a6a";
export {
  keepBuild,
  updateBuild,
  markOld,
  readMarks,
  dropBuild,
  readSpotsFor,
  retrySpots,
  sendSpot,
  spotSet,
  saveSwapped,
  runOrder,
} from "./lineups-send.js?v=ca5eaaab3a6a";
export { tabClick, tabInput } from "./lineups-click.js?v=ca5eaaab3a6a";

/** An upright iPad (columns.js IPAD_QUERY, under 1024 wide). */
const UPRIGHT_QUERY = "(pointer:coarse) and (min-width:600px) and (min-height:501px) and (max-width:1023px)";
let turnHooked = false;

/** On an upright iPad the exposure table's rows stand in two tables side by side, the first half of them (in their sorted order) on the left, the same columns in each; turned back, they are one table
 *  again. A name is whole in both where both fit the band, else every one is "N. Last" (fit-names.js). */
export function splitExposure(el) {
  const box = el.querySelector?.(".lt-ex .exl");
  if (!box) return;
  const [one, two] = box.querySelectorAll("table.ext");
  if (!one) return;
  if (two) {
    one.tBodies[0].append(...two.tBodies[0].rows);
    two.remove();
  }
  const names = [...one.querySelectorAll(".exn .pn")];
  for (const b of names) b.dataset.fit ??= b.textContent;
  for (const b of names) b.textContent = b.dataset.fit;
  const rows = [...one.tBodies[0].rows];
  if (!globalThis.matchMedia?.(UPRIGHT_QUERY).matches || rows.length < 2) return;
  const right = one.cloneNode(false);
  right.append(one.tHead.cloneNode(true), document.createElement("tbody"));
  right.tBodies[0].append(...rows.slice(Math.ceil(rows.length / 2)));
  one.after(right);
  if (box.scrollWidth <= box.clientWidth) return;
  for (const b of box.querySelectorAll(".exn .pn")) b.textContent = b.dataset.fit.replace(/^(\S)\S*\s+/, "$1. ");
}

/** Draws the tab (nothing when the page has no tab element, as in the panel's own tests). */
export function renderTab(X, c, own) {
  const el = X.lel;
  if (!el) return;
  const seat = (men, pins) => own.lateSwapSeat(men, pins); // pins: a Late run's Started and Lock men (lineups-tab-view.js viewModel)
  const key = `${X.P.lt?.view ?? ""}|${X.P.lt?.kind ?? ""}|${X.P.lt?.show ?? "cards"}`; // the same list as last time: its boxes keep their place
  // The boxes are sized before their scroll is put back: a box with no height limit yet has nothing to scroll.
  keepScroll(el, X.tabScrollKey === key, () =>
    keepFocus(el, () => {
      el.innerHTML = lineupsTabHtml(X.P, c, {
        dash: X.dash,
        seat,
        swapCtx: swapContext(c, own.lateSwapSeat),
        swapCtxOf: (m) => swapContextFor(c, own.lateSwapSeat, m),
        notes: own.notesHtml(X.P, c, { tab: true }),
      });
      sizeBoxes(el);
    }),
  );
  X.tabScrollKey = key;
  placeSpotMenu(el);
  spotCount(el);
  if (el.addEventListener && !countHooked.has(el)) {
    countHooked.add(el);
    el.addEventListener(
      "scroll",
      (e) => {
        if (e.target?.classList?.contains("lt-spotbtns")) spotCount(el);
      },
      true,
    );
  }
  splitExposure(el);
  sizeBoxes(el); // the split halves the table's height and moves the cards up: sized from where they stand now, not from where they stood (an upright iPad drew them cut short)
  if (!turnHooked && globalThis.matchMedia) {
    turnHooked = true;
    globalThis.matchMedia(UPRIGHT_QUERY).addEventListener?.("change", () => sized.forEach((x) => splitExposure(x)));
  }
  refit(el);
  if (!sized.has(el) && typeof ResizeObserver !== "undefined") new ResizeObserver(() => sizeBoxes(el)).observe(el); // the tab shown, or its top area changed height, after the draw: sized again (Adam 12-02)
  sized.add(el);
  if (!resizeHooked && typeof window !== "undefined" && window.addEventListener) {
    resizeHooked = true;
    window.addEventListener("resize", () =>
      sized.forEach((x) => {
        sizeBoxes(x);
        placeSpotMenu(x);
        spotCount(x);
      }),
    );
    // The boxes reach the window's bottom wherever the page is scrolled (Adam 12-02): sized from their on-screen top, again on each scroll (one frame at a time).
    let queued = false;
    window.addEventListener(
      "scroll",
      () => {
        if (queued) return;
        queued = true;
        (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(() => {
          queued = false;
          sized.forEach((x) => {
            if (x.isConnected !== false) sizeBoxes(x);
          });
        });
      },
      { passive: true },
    );
  }
}
const sized = new Set(); // the tab elements drawn, sized again when the window changes size
let resizeHooked = false;

/** The tab's own scrolling boxes (the cards, the exposure table and Compare's tables, lineups.css): a redraw (a swap, a Save, a
 *  refresh) keeps where each was, as the player card does (card.js); `same` false (another view) starts them at the top. */
const SCROLL_BOXES = [".lt-cards", ".lt-ex", ".cp-scroll"];
/** Scrolling boxes with a height of their own (lineups.css; sizeBoxes must not set one): a redraw keeps where each was, and another
 *  view starts each with its active button in view (showActive). The Spot filter's two rows of buttons. */
const HELD_BOXES = [".lt-spotbtns"];

/** Scrolls a held box, inside itself only, so its active (.on) button is in view. Browser only. */
export function showActive(box) {
  const on = box?.querySelector?.("button.on");
  if (!on?.getBoundingClientRect || !box.getBoundingClientRect) return;
  const b = box.getBoundingClientRect(),
    o = on.getBoundingClientRect();
  if (o.top < b.top || o.bottom > b.bottom) box.scrollTop += o.top - b.top - Math.max(0, (b.height - o.height) / 2);
}

/** The Spot filter's count beside its box: how many of the spots' buttons are in view from the top down to the last one fully shown
 *  ("63 of 150"), nothing when they all fit, so a cue shows that more sit below without a scrollbar. Browser only. */
export function spotCount(el) {
  for (const box of el.querySelectorAll?.(".lt-spotbtns") ?? []) {
    const note = box.parentElement?.querySelector(".lt-spotn");
    if (!note || !box.getBoundingClientRect) continue;
    const btns = [...box.querySelectorAll("button")].slice(2); // All and Unassigned are not spots
    const edge = box.getBoundingClientRect().bottom + 1;
    const seen = btns.filter((x) => x.getBoundingClientRect().bottom <= edge).length;
    note.textContent = box.scrollHeight > box.clientHeight + 1 ? `${seen} of ${btns.length}` : "";
  }
}
const countHooked = new WeakSet();

/** The most height a scrolling box may take, its top `docTop` px down the screen (its on-screen top, negative once scrolled past: the box's bottom stays at the window's) on a screen `viewH` px tall: the room left below its
 *  top, so at the top of the page the whole box is on screen. A box so far down that less than `least` is left (Compare's lower
 *  tables) takes a screen less two gaps, and is reached by scrolling the page. */
export function boxHeight(docTop, viewH, { gap = 12, least = 320 } = {}) {
  const room = Math.floor(viewH - docTop - gap);
  return room >= least ? room : Math.max(least, viewH - 2 * gap);
}

/** Sizes each scrolling box to the screen (boxHeight), in page order, as sizing one moves those under it. Below 600px wide the
 *  boxes do not scroll (lineups.css) and keep no limit. Browser only. */
export function sizeBoxes(el) {
  if (typeof window === "undefined" || !el.querySelectorAll) return;
  // The phone view in one column (a phone, or a tablet under 900 px, Adam 7:00 PM 12-02) sets no box height: a screen-high exposure table pushed the lineups a screen below a player filter (phone.css caps the table, the lineups flow).
  const wide =
    (window.matchMedia?.("(min-width:600px)").matches ?? true) &&
    !(document.body?.classList.contains("phone") && window.innerWidth < 900);
  const s = remScale();
  for (const b of el.querySelectorAll(SCROLL_BOXES.join(","))) {
    b.style.maxHeight = wide
      ? `${boxHeight(b.getBoundingClientRect().top, window.innerHeight, { gap: 12 * s, least: 320 * s })}px`
      : "";
  }
}

/** Where an open spot menu goes: below its chip, or above it when there is less room below than the menu needs and more above.
 *  roomTop and roomBottom are the edges of what can be seen (the cards box within the screen); the menu's own list scrolls inside
 *  the height returned, so its new-spot rows and name box under the list stay in view. */
export function menuPlacement({ anchorTop, anchorBottom, roomTop, roomBottom, need, gap = 6, least = 140 }) {
  const below = roomBottom - anchorBottom - gap,
    above = anchorTop - roomTop - gap;
  const up = need > below && above > below;
  return { up, maxHeight: Math.max(least, Math.floor(up ? above : below)) };
}

/** Places the open spot menu (menuPlacement) and brings the whole of it into view. Browser only. */
export function placeSpotMenu(el) {
  const m = el.querySelector?.(".spmenu");
  if (!m?.getBoundingClientRect || typeof window === "undefined") return;
  m.classList.remove("up");
  m.style.maxHeight = "";
  const a = m.parentElement.getBoundingClientRect(),
    box = m.closest(".lt-cards")?.getBoundingClientRect();
  const p = menuPlacement({
    anchorTop: a.top,
    anchorBottom: a.bottom,
    roomTop: Math.max(0, box?.top ?? 0),
    roomBottom: Math.min(window.innerHeight, box?.bottom ?? window.innerHeight),
    need: m.getBoundingClientRect().height,
    gap: 6 * remScale(),
    least: 140 * remScale(),
  });
  m.classList.toggle("up", p.up);
  m.style.maxHeight = `${p.maxHeight}px`;
  // The list opens at the card's own spot, scrolled inside the list only.
  const list = m.querySelector(".splist"),
    mine = list?.querySelector(".spm.mine");
  if (mine && list.getBoundingClientRect)
    list.scrollTop = Math.max(
      0,
      mine.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 4 * remScale(),
    );
  m.scrollIntoView?.({ block: "nearest" });
}
export function keepScroll(el, same, draw) {
  const held = SCROLL_BOXES.map((s) => el.querySelector?.(s)?.scrollTop ?? 0),
    kept = HELD_BOXES.map((s) => el.querySelector?.(s)?.scrollTop ?? 0);
  draw();
  HELD_BOXES.forEach((s, i) => {
    const box = el.querySelector?.(s);
    if (!box) return;
    if (!same) showActive(box);
    else if (kept[i]) box.scrollTop = kept[i];
  });
  if (!same) return;
  SCROLL_BOXES.forEach((s, i) => {
    const box = el.querySelector?.(s);
    if (box && held[i]) box.scrollTop = held[i];
  });
}

/** The smaller sizes a phone's or iPad's card name takes, in turn, where even "N. Last" is too wide: a surname is never cut. */
const NAME_REM = ["0.75rem", "0.6875rem", "0.625rem", "0.5625rem"];

/** A row whose whole name does not fit shows the first name as an initial ("O. Okongwu"), so the last name and the chips always
 *  show; a row that fits keeps the whole name. Measured after the draw, in the browser only. Returns how many it shortened. Every
 *  name is measured before any is changed: a change between two measures makes the browser lay the page out again, which at 150
 *  cards (1,200 names) took about 200 ms a draw. Each name's box is its own grid cell, so shortening one never moves another.
 *  An initial and last name still too wide goes to the last name, then "Gilgeous-A.", at full size (fit-names.js nameForms). */
export function fitNames(el) {
  const all = [...(el.querySelectorAll?.(".crow .pn[data-short]") ?? [])];
  const whole = (b) => b.title.replace(/^Open (.*)'s card$/, "$1");
  // A phone and an iPad: one form on every row, the whole name where all of them fit, else "N. Last"; a surname is never cut or dotted.
  if (globalThis.matchMedia?.(PHONE_QUERY).matches) {
    // the card draws data-ph on one line (phone.css)
    for (const b of all) {
      b.style.removeProperty("--phfs");
      b.dataset.ph = whole(b);
    }
    if (!all.some((b) => isCut(b))) return 0;
    for (const b of all) b.dataset.ph = b.dataset.short;
    for (const b of all.filter((x) => isCut(x)))
      for (const size of NAME_REM) {
        b.style.setProperty("--phfs", size);
        if (!isCut(b)) break;
      }
    return 0;
  }
  if (globalThis.matchMedia?.(IPAD_QUERY).matches) {
    for (const b of all) {
      b.style.fontSize = "";
      b.textContent = whole(b);
    }
    if (!all.some((b) => isCut(b))) return 0;
    for (const b of all) b.textContent = b.dataset.short;
    shrinkNames(all); // the row stays one line: one still squeezed by his tags is drawn smaller
    return all.length;
  }
  // The desktop's Lineups tab: one size and one line on every row (Adam 12-25), and one form for every card (R72): whole names where all of them are short enough and fit, else "N. Last" on every row.
  // One still too wide takes a shorter form, and only one whose shortest form is too wide is drawn smaller, never cut.
  if (all[0]?.closest?.("#lineups")) {
    for (const b of all) {
      b.style.fontSize = "";
      if (b.textContent !== whole(b)) b.textContent = whole(b);
    }
    if (all.some((b) => cardName(whole(b)) !== whole(b) || isCut(b)))
      for (const b of all) b.textContent = b.dataset.short;
    for (const b of all.filter((x) => isCut(x)))
      [b.dataset.short, ...nameForms(b.dataset.short).slice(1)].some((form) => {
        b.textContent = form;
        return !isCut(b);
      });
    shrinkNames(all);
    return 0;
  }
  // Late Optimize's result rows are one list with one name form: whole where every one fits, else "N. Last" on every row
  const late = all.filter((b) => b.closest?.(".lres"));
  for (const b of late) {
    b.style.fontSize = "";
    b.textContent = whole(b);
  }
  if (late.some((b) => isCut(b))) {
    for (const b of late) b.textContent = b.dataset.short;
    shrinkNames(late);
  }
  const names = all.filter((b) => !late.includes(b) && !nameForms(b.dataset.short).includes(b.textContent)); // already shortened: left alone
  const cut = names.filter((b) => isCut(b));
  for (const b of cut) b.textContent = b.dataset.short;
  // An initial and last name still too wide wraps at its space instead (optimizer-panel.css .nwrap): a name is never cut (walkthrough 12-14, item 3).
  for (const b of all) {
    if (late.includes(b) || b.textContent !== b.dataset.short || b.classList?.contains("nwrap") || !isCut(b)) continue;
    const shorter = nameForms(b.dataset.short).slice(1);
    const fits = shorter.some((form) => {
      b.textContent = form;
      return !isCut(b);
    });
    if (!fits) b.classList?.add("nwrap");
  }
  return cut.length;
}

/** Each name wider than its box is drawn smaller, half a pixel at a time, just until it fits (never under half the root size). */
function shrinkNames(names) {
  for (const b of names.filter((x) => isCut(x))) {
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    for (let px = parseFloat(getComputedStyle(b).fontSize) - 0.5; px >= root / 2 && isCut(b); px -= 0.5)
      b.style.fontSize = `${(px / root).toFixed(4)}rem`;
  }
}

/** True when the text of a name is wider than its box (the ellipsis is showing). scrollWidth is a whole number, so a name 0.4px too
 *  wide reads as fitting; the text's own width, measured with a range, is exact. */
export function isCut(b) {
  if (b.scrollWidth > b.clientWidth) return true;
  if (typeof document === "undefined" || !b.getBoundingClientRect) return false;
  const r = document.createRange();
  r.selectNodeContents(b);
  return r.getBoundingClientRect().width > b.getBoundingClientRect().width + 0.05;
}

// The page's fonts arrive in pieces (a weight is fetched when the first text in it is drawn), so a name measured right after a draw
// can change width a moment later: measure again when the fonts are ready, when any font finishes loading, and on the next frame.
const fitted = new Set();
let hooked = false;
export function refit(el) {
  fitNames(el);
  fitted.add(el);
  if (typeof document === "undefined") return;
  if (document.fonts && document.fonts.status !== "loaded") document.fonts.ready.then(() => fitNames(el)); // only while fonts load: reading fonts.ready on every redraw made the browser recalculate the page's style (150-290 ms a lock or exclude click, 11-20); loaded, the measure above stands
  if (!hooked && document.fonts?.addEventListener) {
    hooked = true;
    document.fonts.addEventListener("loadingdone", () => fitted.forEach((x) => fitNames(x)));
  }
  globalThis.requestAnimationFrame?.(() => fitNames(el));
}

export const buildOf = (P, bid) => (P.builds ?? []).find((b) => b.id === bid);
/** The ids of the lineup a key names ("b:<build id>:<index>" built, "s:<saved id>" saved), or undefined. */
const idsOf = (P, key) => {
  const [kind, a, i] = key.split(":");
  return kind === "b" ? buildOf(P, a)?.lineups[+i]?.ids : P.saved.find((l) => String(l.id) === a)?.slots;
};
/** The mode of the card a key names: its build's or its saved lineup's (null when unknown). */
const modeOfKey = (P, key) => {
  const [kind, a] = key.split(":");
  return (kind === "b" ? buildOf(P, a)?.mode : P.saved.find((l) => String(l.id) === a)?.mode) ?? null;
};

/** A card's own name, for a message that names it: a built lineup by its build's mode and time ("Cash 5:43 PM ET, Lineup 3"). */
export const labelOf = (X, e) =>
  e?.kind === "saved"
    ? savedLabel(e.l, X.P.svNames, X.P.saved)
    : `${e?.mode} build of ${builtAtText(e?.builtAt)}, Lineup ${e?.n}`;

export function download(X, given, own) {
  const c = X.ctx();
  // Lineups a later build of their mode failed to replace are in no file until one works (Adam 12-15, landmine 1): they are left out and
  // counted, and the rest are written; only a file of nothing else is refused (money review 12-15).
  const isOld = (e) => e.kind === "build" && Boolean(buildOf(X.P, e.bid)?.failed),
    old = given.filter(isOld),
    entries = given.filter((e) => !isOld(e));
  if (old.length && !entries.length)
    return X.toast(
      oldRefusal(
        buildOf(X.P, old[0].bid),
        `DK file not written. ${old[0].mode} build of ${builtAtText(old[0].builtAt)}:`,
      ),
      "err",
    );
  // A man a new pull took off the slate is named before anything else is checked: a built lineup by its frozen men against the board now
  // (lineupRefusals), a saved one by the board now (savedRefusal). A man who is Out goes in the file like any other (Adam 2:59 PM 12-24). The
  // file is named from what it holds, never from the panel's mode.
  const part = entries.every((e) => e.kind === "saved")
    ? "saved"
    : [...new Set(entries.map((e) => (e.kind === "saved" ? "saved" : e.mode)))].join("-");
  for (const e of entries) {
    const l = e.kind === "build" ? buildOf(X.P, e.bid)?.lineups[e.i] : null;
    const words = e.kind === "build" ? lineupRefusals(l?.men ?? l?.slots ?? [], c.byId) : [];
    const refused =
      e.kind === "build"
        ? words.length
          ? `${labelOf(X, e)}: ${words.join(", ")}.`
          : null
        : own.savedRefusal(e.l, c.byId, c.knownName);
    if (refused) return X.toast(`DK file not written. ${refused}`, "err");
  }
  // A Late run's card keeps its Started and Lock men in their slots in the file too (walkthrough 12-15, fault 1), and a saved lineup is
  // written slot for slot as it was saved (second walkthrough 12-15).
  const out = own.dkCsv(
    entries.map((e) => e.ids.map((id) => c.byId.get(id) ?? null)),
    {
      pinsOf: (i) =>
        entries[i].kind === "build" ? latePinsOf(buildOf(X.P, entries[i].bid), entries[i].ids) : pinAll(entries[i].ids),
    },
  );
  // The file's problems count the lineups in the file; the message names the card Adam sees.
  if (!out.ok)
    return X.toast(
      `DK file not written. ${out.problems[0].replace(/^Lineup (\d+):/, (m, n) => `${labelOf(X, entries[+n - 1])}:`)}`,
      "err",
    );
  own.saveFile(out.text, `${c.name}-${part}-${entries.length}lineups.csv`);
  if (old.length)
    X.toast(
      `${entries.length} ${entries.length === 1 ? "lineup" : "lineups"} written; ${oldCount(old)} left out, from before your last change.`,
      "err",
    );
}

/** A swap's Use: the options are worked out again now (a game may have tipped since the tab drew), then the man goes in. A
 *  saved lineup changes on the page only (`swapped`, with the men as saved kept in `orig`); Save keeps it as a new saved lineup. */
export function swapUse(X, key, inId, own) {
  const { P } = X,
    open = P.swap,
    ids = idsOf(P, key);
  // The men sit as the card draws them (cardSeat), so a swap replaces one man and moves nobody else.
  const seat = ids ? cardSeat(own.lateSwapSeat, key[0] === "b" ? buildOf(P, key.split(":")[1]) : null, ids) : null;
  const o =
    ids && open?.key === key ? swapOptions(ids, open.id, swapContextFor(X.ctx(), seat, modeOfKey(P, key))) : null; // the card's own mode's excludes, locks and NO (review 11-20)
  const wait = o ? useWait(o.out, X.ctx().byId.get(inId)) : null; // checked again at the click: a guess may have started since the panel drew (review 11-21 round 2, item 3)
  if (wait) {
    X.toast(wait, "err");
    return own.render(X);
  } // the panel stays open, Use held
  P.swap = null;
  if (!o?.options.some((x) => x.p.dk_id === inId)) {
    X.toast("That swap is no longer legal; pick again.");
    return own.render(X);
  }
  const next = swapIds(o, inId);
  if (key[0] === "b") {
    // The lineup's frozen men are rebuilt with it: the men who stay keep the rows the build answered with, the man swapped in is
    // his row on the board now (frozen from here), so the card, the totals and the DK file check all follow the new men. The
    // build is kept again with the swap.
    const [, bid, idx] = key.split(":"),
      i = +idx,
      b = buildOf(P, bid),
      km = modeOfKey(P, key),
      c0 = X.ctx();
    const live = (km === "Cash" || km === "GPP") && km !== c0.noMode ? byIdInMode(c0.byId, km) : c0.byId; // the man swapped in is frozen on the card's own mode's figures (thumbs per mode, Adam 1:24 PM 11-20)
    const frozen = new Map((b.lineups[i].men ?? []).map((m) => [m.dk_id, m]));
    updateBuild(
      X,
      {
        ...b,
        lineups: b.lineups.map((l, j) =>
          j === i ? { ids: next, men: next.map((id) => frozen.get(id) ?? compactRow(live.get(id))) } : l,
        ),
      },
      own,
    );
  } else
    P.saved = P.saved.map((l) =>
      String(l.id) === key.slice(2) ? { ...l, orig: l.orig ?? l.slots, slots: next, swapped: true } : l,
    );
  own.render(X);
  X.onWork();
}

/** Compare's state with its ticks taken off (they are places in the list, which shift when a lineup or a build goes). */
export const noPicks = (cmp) => (cmp ? { ...cmp, picks: [] } : cmp);

/** The panel on the mode of the lineup acted on (Late swap from a Cash card builds in Cash). */
export function inModeOf(X, mode) {
  if (!mode || X.P.mode === mode || X.P.running) return; // never during a build: its mode's picks and lineup are what it reads (review 11-20); the late swap switch refuses then too
  X.P.mode = mode;
  X.onMode(mode);
  X.onMemory();
}

// ---------- the latest build (kept per slate on the server, slate/builds.js) ----------
/** Reads the slate's builds (only while that slate is still on show). A build made here whose write has not landed stays in front.
 *  Until a read succeeds the list is unknown, never "none". A build too large to send as the page closed goes first (leave-saves.js). */
export function readBuildsFor(X, name, own) {
  const { P } = X,
    get = () => X.api(`/api/slate/${encodeURIComponent(name)}/builds`);
  const read = (sendKeptBuilds(X, name)?.then(get) ?? get())
    .then((out) => {
      if (name === X.ctx().name) {
        Object.assign(P, {
          builds: mergeBuilds(P.builds ?? [], out.builds.map(fromRecord)),
          buildsReady: true,
          buildsError: null,
        });
        own.render(X);
      }
    })
    .catch((e) => {
      if (name === X.ctx().name) {
        Object.assign(P, { buildsReady: false, buildsError: e.message });
        own.render(X);
      }
    })
    .finally(() => {
      if (P.buildsReading === read) P.buildsReading = null;
    });
  P.buildsReading = read;
  return read;
}

/** A panel click after a failed read of the builds tries it again. */
export function retryBuilds(X, own) {
  if (X.P.buildsError && !X.P.buildsReading && X.ctx().name) readBuildsFor(X, X.ctx().name, own);
}

/** Sends one change of the builds for the slate it was made on, behind the earlier ones of that slate. The page already shows it;
 *  a write that fails says so, and the build stays on the page for the time being. A write the server refused because it holds
 *  a newer build (NEWER_BUILD: made in another window), or no longer holds this one (NO_BUILD), reads the server's build back, so
 *  the page shows the newer one. */
export const REPLACED = new Set(["NEWER_BUILD", "NO_BUILD"]);
