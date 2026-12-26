// The Late Optimize section's markup (Adam 9:22-9:34 PM 12-08; drawn by lateswap-panel.js in the optimizer panel, and its lock in the
// player list's rows): the heading with Clear, one line saying how it works, a started switch per game, the 8 slots (a Started man in his
// spot, a Lock drawn where he fits, or open), the lineup count and Settings on/off, and the list of the lineups
// Late optimize made. Pure strings, tested in node (tests/late_optimize.test.mjs).
import { esc, ICON, money } from "./board-util.js?v=d31d0f847650";
import { SLOTS } from "./slots.js?v=d31d0f847650";
import { cardRowHtml, floorHtml, shortName, totals } from "./card-row.js?v=d31d0f847650";
import { slotState, tabSlot, slotWords, resultWord, markOverLine } from "./late-optimize.js?v=d31d0f847650";
import { nowTotal, withBuiltFigures } from "./build-stamps.js?v=d31d0f847650";
import { builtOnOf, boostOf } from "./recent-builds.js?v=d31d0f847650";
import { boostLineHtml } from "./logic-screen.js?v=d31d0f847650";
import { buildOnHtml } from "./settings-panel.js?v=d31d0f847650";
import { whyHtml } from "./foot-notes.js?v=d31d0f847650";

/** The one line under the heading: how the section works, in plain words. */
export const HOW =
  "Lock: in every lineup, at any spot. Started: he stays in that spot. To add a started man, press his lock on the position tab of his DraftKings spot (PG to UTIL). Late optimize fills the rest from games not started.";
/** The same line on the phone, where the tabs are the position buttons of the Players screen. */
export const HOW_PHONE =
  "Lock: in every lineup, at any spot. Started: he stays in that spot. To add a started man, go to Players, pick the position of his DraftKings spot (PG to UTIL) and press his lock. Late optimize fills the rest from games not started.";

/** How a Started man at slot index `at` is moved, "To move him, press his lock in the player list on the G or UTIL tab", or "" when he can play no other spot. */
function moveWords(p, at) {
  const others = SLOTS.filter((s, i) => i !== at && (p.roster_positions ?? []).includes(s));
  if (!others.length) return "";
  const tabs = others.length === 1 ? others[0] : `${others.slice(0, -1).join(", ")} or ${others.at(-1)}`;
  return `To move him, press his lock in the player list on the ${tabs} tab`;
}

/**
 * The player row's lock in Late Optimize. A man whose game has not started becomes a Lock from any tab, at any spot, and comes out when it is
 * pressed again. A Started man goes to the position tab's slot (tabSlot; the ALL tab: the first slot free for him): his button shows his slot,
 * moves him when pressed from another tab, and takes him out from the same tab or from ALL. v: lsView's answer; tab: the player list's position tab.
 */
export function lockButton(p, v, tab) {
  const at = v.inLineup.get(p.dk_id),
    idx = tabSlot(tab),
    started = at == null ? v.started?.has(p.dk_id) === true : slotState(at, p.dk_id, v) === "started";
  const name = esc(p.name),
    here = idx == null ? null : SLOTS[idx];
  const button = (cls, title, slot = "") =>
    `<button class="lslk${cls}" data-lslock="${esc(p.dk_id)}" title="${title}">${ICON.lock}${slot ? `<i>${slot}</i>` : ""}</button>`;
  if (v.busy) return `<button class="lslk" disabled title="A build is running">${ICON.lock}</button>`;
  if (!started)
    return at == null
      ? button("", `Lock ${name}: in every lineup, at any spot`)
      : button(" on", `${name} is a Lock: in every lineup, at any spot. Press to take him out`);
  if (here && !(p.roster_positions ?? []).includes(here))
    return `<button class="lslk" disabled title="${name} cannot play ${here}">${ICON.lock}</button>`;
  if (at == null)
    return button(
      "",
      here
        ? `His game has started: put ${name} at ${here}, his spot in every lineup`
        : `His game has started: put ${name} in the first spot free for him. Use the tab of his DraftKings spot to pick it`,
    );
  if (here && idx !== at) return button(" on frz", `Started at ${SLOTS[at]}: press to move him to ${here}`, SLOTS[at]);
  const move = moveWords(p, at);
  return button(" on frz", `Started at ${SLOTS[at]}: press to take him out.${move ? ` ${move}` : ""}`, SLOTS[at]);
}

/** One slot row of the section. */
function slotRow(i, p, v, dash, colourOf) {
  const slot = SLOTS[i];
  const out = (title) =>
    `<button class="unpin" data-op="lsout" data-i="${i}"${v.busy ? ` disabled title="A build is running"` : ` title="${esc(title)}"`}>${ICON.lock}<i>×</i></button>`;
  if (p === undefined) return cardRowHtml({ slot, p, dash, cls: "lslot open", ctl: "", emptyLabel: "Open" });
  if (p.gone)
    return cardRowHtml({
      slot,
      p,
      dash,
      colourOf,
      cls: "lslot gonetag",
      note: "off the slate",
      ctl: out(`Take ${p.name ?? "him"} out of ${slot}`),
    });
  const started = slotState(i, p.dk_id, v) === "started",
    byGame = v.byGame?.has(i) ?? (started && v.hand?.has(p.dk_id) !== true), // his game has started, by the clock or its chip
    byHand = started && !byGame,
    check = v.check?.has(i) === true;
  const move = started ? moveWords(p, i) : "";
  const why = !started
    ? `Lock, any spot: ${p.name} is in every lineup wherever he fits best; ${slot} is only where he is drawn`
    : `Started at ${slot}: ${check ? `his game started while he was a Lock; check ${slot} is his DraftKings spot` : byHand ? "you marked him, so he stays in this spot in every lineup" : "his game has started, so he stays in this spot in every lineup"}.${move ? ` ${move}` : ""}`;
  // The small switch: Started, Lock or clear. A man whose game has started is neither Lock nor hand mark; S is offered only to confirm a seat that was never Adam's choice.
  const mk = (m, label, on, title) =>
    `<button class="lsm${on ? " on" : ""}" data-op="lsmark" data-i="${i}" data-m="${m}" aria-pressed="${on}"${v.busy ? ` disabled title="A build is running"` : ` title="${esc(title)}"`}>${label}</button>`;
  const marks = byGame
    ? check
      ? mk(
          "started",
          "S",
          false,
          `Press when ${slot} is ${p.name}'s DraftKings spot. ${move || `${slot} is the only spot he can play`}`,
        )
      : ""
    : // each title says his mark now (walkthrough 12-15, fault 7); S pressed on his own Started mark takes it off, back to Lock
      mk(
        started ? "lock" : "started",
        "S",
        started,
        started
          ? `You marked ${p.name} Started at ${slot}: press to take the mark off (he becomes a Lock, any spot). ${move}`.trim()
          : `${p.name} is a Lock, any spot. Press to mark him Started, so he stays at ${slot} in every lineup`,
      ) +
      mk(
        "lock",
        ICON.lock,
        !started,
        started
          ? `Make ${p.name} a Lock: in every lineup, at any spot`
          : `${p.name} is a Lock: in every lineup, at any spot. Press × to take him out`,
      );
  const ctl = `<span class="lsmk">${marks}${mk("clear", "×", false, `Take ${p.name} out`)}</span>`;
  return cardRowHtml({
    slot,
    p,
    dash,
    colourOf,
    cls: `lslot ${started ? "frz" : "pnd"}`,
    note: slotWords({ started, byHand, check }),
    noteOnly: true,
    fit: true,
    attrs: ` title="${esc([why, p.oppText ? `${p.team} ${p.oppText}` : ""].filter(Boolean).join(" · "))}"`,
    ctl,
  });
}

/** The line naming the men whose game started while they were Locks, so their spot was never Adam's choice; "" with none. */
export function checkHtml(v) {
  const men = SLOTS.flatMap((slot, i) =>
    v.check?.has(i) && v.men[i] && !v.men[i].gone ? [[shortName(v.men[i].name), slot]] : [],
  );
  if (!men.length) return "";
  const text =
    men.length === 1
      ? `${men[0][0]}'s game started: check that ${men[0][1]} is his DraftKings spot.`
      : `Games started: check that these are their DraftKings spots: ${men.map(([n, slot]) => `${n} ${slot}`).join(", ")}.`;
  return `<div class="lotip" role="status">${esc(text)} Press S if right; if not, press his lock on the right position tab.</div>`;
}

/** The started switch per game: a pressed game's men leave the pool for open slots (a man of it in the slots is Started, in that spot). */
export function gamesHtml(v) {
  const one = (g) => {
    const title = g.tipped
      ? "Its game has tipped: its men in your slots stay in their spots, and no other is added"
      : `${g.started ? "Marked started: its men in your slots stay in their spots, and no other is added" : "Not started: its men can fill open slots, and its Locks can take any spot"}${g.byHim ? " (your mark)" : g.tipKnown ? " (by its tip time)" : " (no tip time: marked started until you change it)"}. Press to change.`;
    return `<button class="lg${g.started ? " on" : ""}" data-op="lsgame" data-g="${esc(g.game)}" aria-pressed="${g.started}" title="${title}">${g.started ? "✓ " : ""}${esc(g.game)}</button>`;
  };
  const over = markOverLine(v.games);
  return `<div class="logames"><span>Started</span>${(v.games ?? []).map(one).join("")}</div>${over ? `<div class="lotip" role="status">${esc(over)}</div>` : ""}`;
}

/** The lineup count, the Build on switch (Cash: settings-panel.js buildOnHtml, "" in GPP; read with Settings off too) and the Settings on/off switch, beside Late optimize. */
export function controlsHtml(count, plain, bad = null, buildOn = "") {
  const set = plain
    ? `Settings off: ${buildOn ? "the highest total of what Build on names" : "top projections"}, with only these Started men and Locks, the started games and the cap`
    : "Settings on: your Build settings, excludes, NO list and Min % / Max % apply (build locks never do: only these Started men and Locks are in every lineup)";
  return (
    `<div class="loctl"><label>Lineups<button class="lostep" data-op="lscount" data-s="-1" aria-label="One fewer lineup">−</button><input data-lscount value="${esc(count)}" inputmode="numeric" autocomplete="off"${bad ? ` class="bad" title="${esc(bad)}"` : ""}><button class="lostep" data-op="lscount" data-s="1" aria-label="One more lineup">+</button></label>${buildOn}` +
    `<button class="loset${plain ? " off" : ""}" data-op="lsplain" aria-pressed="${!plain}" title="${set}. Press to switch.">Settings ${plain ? "off" : "on"}</button></div>`
  );
}

/** Late Optimize's lineup count in the phone's top Build row, beside Cash / GPP and Late optimize (walkthrough 12-15, fault 8): the same box
 *  and steps as the section's own (lsInput, lscount), drawn only on the phone (phone.css; the desktop keeps the one in the section). */
export function topCountHtml(count, bad = null) {
  return `<div class="cntrow lscnt"><label>Lineups<button type="button" class="ph-step" data-op="lscount" data-s="-1" aria-label="One fewer lineup">−</button><input data-lscount value="${esc(count)}" inputmode="numeric" autocomplete="off" aria-label="Late Optimize lineups"${bad ? ` class="bad" title="${esc(bad)}"` : ""}><button type="button" class="ph-step" data-op="lscount" data-s="1" aria-label="One more lineup">+</button></label></div>`;
}

/** The section's heading, how-to line, games, slots and totals; v from lsView, `asOf` the time it reads as now. */
export function sectionHtml(P, c, v, { dash, capLine, asOf, phone = false, lead = "" }) {
  const filled = v.men.filter((p) => p !== undefined);
  const head = `<div class="luh lohd"><span>Late Optimize${whyHtml(phone ? HOW_PHONE : HOW)}</span><span class="lor">${asOf}<button class="loclr" data-op="lsclear"${v.busy || (!filled.length && !P.ls?.waiting) ? " disabled" : ""} title="Empty every slot, Started men and Locks too, and forget the men of a lineup brought in who wait for their game">Clear</button></span></div>`;
  const key = `<div class="lokey"><span class="k frz" title="His game has started, or you pressed S: he stays in this spot in every lineup">Started, this spot</span><span class="k pnd" title="He is in every lineup, wherever he fits best; the slot is only where he is drawn">Lock, any spot</span><span class="k" title="Late optimize fills it">Open</span></div>`;
  // lead: the mode's message, drawn over the slots on the phone, where under the panel it was a screen below them (walkthrough 12-24)
  return (
    `${head}${key}${gamesHtml(v)}${lead}${checkHtml(v)}${SLOTS.map((_, i) => slotRow(i, v.men[i], v, dash, c.colourOf)).join("")}` +
    capLine(filled, { dash, cash: P.mode === "Cash" }) +
    controlsHtml(P.lsCount ?? 5, P.ls.plain === true, P.lsCountBad ?? null, buildOnHtml(P))
  );
}

/** The lineups Late optimize made, best first: each a row that loads it into the working lineup, and Copy (one line per slot, for
 *  DraftKings' edit screen). Its heading says the mode and whether settings were on. byId: the board's rows now; rows: the same in the run's
 *  mode. The total and the men under it are both as built (landmine 3, 12-15); "now 315.1" is said when the board adds up to something else.
 *  state: the run's line (build-stamps.js stateHtml); a run marked old (res.failed) has its Copy off. */
export function resultsHtml(
  res,
  byId,
  { dash = () => "—", colourOf = null, showAll = false, rows = byId, state = "" } = {},
) {
  if (!res?.lineups.length) return "";
  const n = res.lineups.length,
    pins = new Set([...Object.keys(res.pinned ?? {}), ...(res.late?.started ?? []), ...(res.late?.lock ?? [])]), // his own men: the rest are the ones added
    frozen = res.lineups.some((l) => l.men?.length),
    cash = res.mode === "Cash", // a Cash lineup's floor stands beside its projection (card-row.js floorHtml); a GPP one's is never named
    builtOn = builtOnOf(res);
  const head = `<div class="lorh"><b>${n} lineup${n === 1 ? "" : "s"}</b><span>${esc(res.mode)} ·${builtOn ? ` Built on ${builtOn}s ·` : ""} Settings ${res.plain ? "off" : "on"}${res.kept ? " · from an earlier run" : ""}${frozen ? " · figures as built" : ""}</span></div>${state}`;
  // Each lineup is drawn in full (Adam 7:10 PM 12-14): its 8 men by slot in the panel's row style, never one collapsed line.
  const row = (l, i) => {
    const added = l.ids
      .filter((id) => !pins.has(id))
      .map((id) => shortName(byId.get(id)?.name ?? l.slots.find((m) => m.dk_id === id)?.name ?? id));
    const proj = typeof l.projection === "number" ? l.projection.toFixed(1) : "—",
      sal = typeof l.salary === "number" ? money(l.salary) : "—",
      now = frozen ? nowTotal(l.ids, l.projection, rows) : null;
    const menOf = l.ids.map(
        (id) =>
          withBuiltFigures(byId.get(id), l.men?.find((m) => m.dk_id === id) ?? null) ??
          l.slots.find((m) => m.dk_id === id),
      ),
      floor = cash
        ? floorHtml(totals(menOf).floor, { on: builtOn, why: "a man in this lineup has no floor kept with it", dash })
        : "";
    const men = SLOTS.map((slot, k) => {
      const id = l.ids[k],
        p = menOf[k];
      return cardRowHtml({
        slot,
        p: p ?? { dk_id: id, stale: true },
        dash,
        colourOf,
        cls: "lres",
        ctl: null,
        note: resultWord(res, id), // Started or Lock, never "kept" (walkthrough 12-14, fix 3)
      });
    }).join("");
    const on = i === res.idx;
    return `<div class="lolu${on ? " on" : ""}"><div class="lorow${on ? " on" : ""}"><button class="lopick${cash ? " wfl" : ""}" data-op="lspage" data-i="${i}" title="Select lineup ${i + 1}: Save working lineup saves the selected one"><b>${i + 1}</b><span class="lop">${proj}</span>${floor}<span class="los">${sal}</span><span class="lon">${now ? `<em class="lonow" title="These men on the board now">now ${now}</em>` : ""}${added.map((x) => esc(x).replace(/ /g, "&nbsp;")).join(", ") || "no change"}</span></button><button class="losel${on ? " on" : ""}" data-op="lspage" data-i="${i}" aria-pressed="${on}" title="${on ? `Lineup ${i + 1} is selected: Save working lineup and Download DK CSV use it` : `Select lineup ${i + 1}: Save working lineup and Download DK CSV use it`}">${on ? "✓ Selected" : "Select"}</button><button class="locp" data-op="lscopy" data-i="${i}"${res.failed ? " disabled" : ""} title="Copy lineup ${i + 1} for DraftKings: one line per slot, name and id">Copy</button></div>${boostLineHtml(boostOf(l, res.logic), l.projection)}${men}</div>`;
  };
  const few = showAll ? res.lineups : res.lineups.slice(0, FEW);
  const more =
    n > FEW
      ? `<button class="lomore" data-op="lsall" aria-expanded="${showAll}">${showAll ? "Show fewer" : `Show all ${n} lineups`}</button>`
      : "";
  return `<div class="lores">${head}${few.map(row).join("")}${more}</div>`;
}

/** The kept Late run (a "Late" build, Adam 7:17 PM 12-14) as one line with Open: when it ran, its Started and Lock men, how many lineups. state: its line. */
export function runHtml(b, byId, when, busy = false, state = "") {
  const late = b?.late;
  if (!late) return "";
  const nm = (ids) =>
    ids.map((id) => esc(shortName(byId.get(id)?.name ?? b.lineups[0]?.men?.find((m) => m.dk_id === id)?.name ?? id)));
  const n = b.lineups.length;
  return `<div class="lorun"><span>Last Late run, ${esc(when)}</span><span>Started: ${nm(late.started).join(", ") || "none"}</span><span>Lock: ${nm(late.lock).join(", ") || "none"}</span><span>${n} lineup${n === 1 ? "" : "s"}</span><button class="locp" data-op="lsopen" data-b="${esc(b.id)}"${busy ? " disabled" : ""} title="Draw this run's lineups in full, with Download DK CSV">Open</button>${state}</div>`;
}

/** How many built lineups show before Show all (each drawn in full). */
export const FEW = 3;
