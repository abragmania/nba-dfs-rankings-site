// The Late Optimize section's markup (Adam 9:22-9:34 PM 12-08; drawn by lateswap-panel.js in the optimizer panel, and its lock in the
// player list's rows): the heading with Clear, one line saying how it works, a started switch per game, the 8 slots (locked because his
// game started, locked by him, put there by Late optimize, or open), the lineup count and Settings on/off, and the list of the lineups
// Late optimize made. Pure strings, tested in node (tests/late_optimize.test.mjs).
import { esc, ICON, money } from "./board-util.js";
import { SLOTS } from "./slots.js";
import { cardRowHtml, floorHtml, shortName, totals } from "./card-row.js";
import { slotState, tabSlot, slotWords, resultWord, markOverLine } from "./late-optimize.js";
import { nowTotal, withBuiltFigures } from "./build-stamps.js";
import { builtOnOf } from "./recent-builds.js";
import { buildOnHtml } from "./settings-panel.js";

/** The one line under the heading: how the section works, in plain words. */
export const HOW =
  "Lock men from a position tab (SF tab: he is your SF). Men whose game has tipped show Started; S marks one by hand. Late optimize fills only the open slots, from games not started.";
/** The same line on the phone, which has no position tabs: the lock is on the Players screen. */
export const HOW_PHONE =
  "Go to Players to lock a man: his lock puts him in a slot here. Men whose game has tipped show Started; S marks one by hand. Late optimize fills only the open slots, from games not started.";

/**
 * The player row's lock in Late Optimize: it locks the man at the position tab's slot (tabSlot; the ALL tab: the first slot free for
 * him), his game started or not. A locked man's button shows his slot; pressed again from that slot (or from ALL) it takes him out.
 * v: lsView's answer; tab: the player list's position tab.
 */
export function lockButton(p, v, tab) {
  const at = v.inLineup.get(p.dk_id),
    idx = tabSlot(tab),
    state = at == null ? null : slotState(at, p.dk_id, v);
  const name = esc(p.name),
    here = idx == null ? null : SLOTS[idx];
  if (v.busy) return `<button class="lslk" disabled title="A build is running">${ICON.lock}</button>`;
  if (here && !(p.roster_positions ?? []).includes(here))
    return `<button class="lslk" disabled title="${name} cannot play ${here}">${ICON.lock}</button>`;
  if (state === "started" || state === "kept") {
    const move = here && idx !== at;
    const word = state === "started" ? "Started" : "Lock";
    const title = move
      ? `${word} at ${SLOTS[at]}: lock him at ${here} instead`
      : `${word} at ${SLOTS[at]}: press to take him out`;
    return `<button class="lslk on${state === "started" ? " frz" : ""}" data-lslock="${esc(p.dk_id)}" title="${title}">${ICON.lock}<i>${SLOTS[at]}</i></button>`;
  }
  return `<button class="lslk" data-lslock="${esc(p.dk_id)}" title="Lock ${name} ${here ? `at ${here}` : "in the first slot free for him"}">${ICON.lock}</button>`;
}

/** One slot row of the section. */
function slotRow(i, p, v, dash, colourOf) {
  const slot = SLOTS[i];
  const out = (title) =>
    `<button class="unpin" data-op="lsout" data-i="${i}"${v.busy ? ` disabled title="A build is running"` : ` title="${esc(title)}"`}>${ICON.lock}<i>×</i></button>`;
  if (p === undefined)
    return cardRowHtml({ slot, p, dash, cls: "lslot open", ctl: "", emptyLabel: "Open" });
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
    byHand = v.hand?.has(p.dk_id) === true,
    locked = v.locks?.has(i) === true;
  const clock = started && !byHand; // his game has tipped: the clock started him
  const why = !started
    ? `Lock at ${slot}: your pick, Late optimize keeps him here`
    : byHand
      ? `Started at ${slot}: you marked him, so Late optimize keeps him here`
      : locked
        ? `Started at ${slot}: his game has tipped (you had locked him), so DraftKings will not let him change`
        : `Started at ${slot}: his game has tipped, so DraftKings will not let him change`;
  // The small switch (Adam 7:06 PM 12-14): Started, Lock or clear. A man whose game has tipped is Started by the clock, so S is not offered;
  // one he had locked first keeps his L mark on beside the blue Started tag (walkthrough 12-14, fix 3).
  const mk = (m, label, on, title) =>
    `<button class="lsm${on ? " on" : ""}" data-op="lsmark" data-i="${i}" data-m="${m}" aria-pressed="${on}"${v.busy ? ` disabled title="A build is running"` : ` title="${esc(title)}"`}>${label}</button>`;
  const ctl =
    `<span class="lsmk">` +
    (clock
      ? locked
        ? mk("lock", "L", true, `You locked ${p.name} at ${slot}; his game has tipped, so he is Started too`)
        : ""
      : // each title says his mark now (walkthrough 12-15, fault 7); S pressed on his own Started mark takes it off, back to Lock
        mk(
          started ? "lock" : "started",
          "S",
          started,
          started
            ? `You marked ${p.name} Started at ${slot}: press to take the mark off (he stays as your Lock)`
            : `${p.name} is your Lock at ${slot}. Press to mark him Started by hand, when DraftKings has locked his slot`,
        ) +
        mk(
          "lock",
          "L",
          !started,
          started ? `Make ${p.name} your Lock at ${slot} instead of Started` : `${p.name} is your Lock at ${slot}: Late optimize keeps him here`,
        )) +
    mk("clear", "×", false, `Take ${p.name} out of ${slot}`) +
    `</span>`;
  return cardRowHtml({
    slot,
    p,
    dash,
    colourOf,
    cls: `lslot ${started ? "frz" : "pnd"}`,
    note: slotWords({ started, byHand, locked }),
    attrs: ` title="${esc(why)}"`,
    ctl,
  });
}

/** The started switch per game: a pressed game's men leave the pool for open slots (a man locked in the lineup stays). */
export function gamesHtml(v) {
  const one = (g) => {
    const title = g.tipped
      ? "Its game has tipped: its men are not added"
      : `${g.started ? "Marked started: its men are not added" : "Not started: its men can fill open slots"}${g.byHim ? " (your mark)" : g.tipKnown ? " (by its tip time)" : " (no tip time: marked started until you change it)"}. Press to change.`;
    return `<button class="lg${g.started ? " on" : ""}" data-op="lsgame" data-g="${esc(g.game)}" aria-pressed="${g.started}" title="${title}">${g.started ? "✓ " : ""}${esc(g.game)}</button>`;
  };
  const over = markOverLine(v.games);
  return `<div class="logames"><span>Started</span>${(v.games ?? []).map(one).join("")}</div>${over ? `<div class="lotip" role="status">${esc(over)}</div>` : ""}`;
}

/** The lineup count, the Build on switch (Cash: settings-panel.js buildOnHtml, "" in GPP; read with Settings off too) and the Settings on/off switch, beside Late optimize. */
export function controlsHtml(count, plain, bad = null, buildOn = "") {
  const set = plain
    ? `Settings off: ${buildOn ? "the highest total of what Build on names" : "top projections"}, only your locks, the started games and the cap`
    : "Settings on: your Build settings, excludes, NO list and Min % / Max % apply (build locks never do: only the men in these slots are held)";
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
export function sectionHtml(P, c, v, { dash, capLine, asOf, phone = false }) {
  const filled = v.men.filter((p) => p !== undefined);
  const head = `<div class="luh lohd"><span>Late Optimize</span><span class="lor">${asOf}<button class="loclr" data-op="lsclear"${v.busy || !filled.length ? " disabled" : ""} title="Empty every slot, locked men too">Clear</button></span></div>`;
  const key = `<div class="lokey"><span class="k frz" title="His game has tipped, or you marked him: DraftKings will not let him change">Started</span><span class="k pnd" title="Your own pick to keep">Lock</span><span class="k" title="Late optimize fills it">Open</span></div>`;
  return (
    `${head}<div class="lohow">${phone ? HOW_PHONE : HOW}</div>${key}${gamesHtml(v)}${SLOTS.map((_, i) => slotRow(i, v.men[i], v, dash, c.colourOf)).join("")}` +
    capLine(filled, { dash, cash: P.mode === "Cash" }) +
    controlsHtml(P.lsCount ?? 5, P.ls.plain === true, P.lsCountBad ?? null, buildOnHtml(P))
  );
}

/** The lineups Late optimize made, best first: each a row that loads it into the working lineup, and Copy (one line per slot, for
 *  DraftKings' edit screen). Its heading says the mode and whether settings were on. byId: the board's rows now; rows: the same in the run's
 *  mode. The total and the men under it are both as built (landmine 3, 12-15); "now 315.1" is said when the board adds up to something else.
 *  state: the run's line (build-stamps.js stateHtml); a run marked old (res.failed) has its Copy off. */
export function resultsHtml(res, byId, { dash = () => "—", colourOf = null, showAll = false, rows = byId, state = "" } = {}) {
  if (!res?.lineups.length) return "";
  const n = res.lineups.length,
    pins = new Set(Object.keys(res.pinned ?? {})),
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
    const menOf = l.ids.map((id) => withBuiltFigures(byId.get(id), l.men?.find((m) => m.dk_id === id) ?? null) ?? l.slots.find((m) => m.dk_id === id)),
      floor = cash ? floorHtml(totals(menOf).floor, { on: builtOn, why: "a man in this lineup has no floor kept with it", dash }) : "";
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
    return `<div class="lolu${on ? " on" : ""}"><div class="lorow${on ? " on" : ""}"><button class="lopick${cash ? " wfl" : ""}" data-op="lspage" data-i="${i}" title="Select lineup ${i + 1}: Save working lineup saves the selected one"><b>${i + 1}</b><span class="lop">${proj}</span>${floor}<span class="los">${sal}</span><span class="lon">${now ? `<em class="lonow" title="These men on the board now">now ${now}</em>` : ""}${esc(added.join(", ") || "no change")}</span></button><button class="losel${on ? " on" : ""}" data-op="lspage" data-i="${i}" aria-pressed="${on}" title="${on ? `Lineup ${i + 1} is selected: Save working lineup and Download DK CSV use it` : `Select lineup ${i + 1}: Save working lineup and Download DK CSV use it`}">${on ? "✓ Selected" : "Select"}</button><button class="locp" data-op="lscopy" data-i="${i}"${res.failed ? " disabled" : ""} title="Copy lineup ${i + 1} for DraftKings: one line per slot, name and id">Copy</button></div>${men}</div>`;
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
  const nm = (ids) => ids.map((id) => esc(shortName(byId.get(id)?.name ?? b.lineups[0]?.men?.find((m) => m.dk_id === id)?.name ?? id)));
  const n = b.lineups.length;
  return `<div class="lorun"><span>Last Late run, ${esc(when)}</span><span>Started: ${nm(late.started).join(", ") || "none"}</span><span>Lock: ${nm(late.lock).join(", ") || "none"}</span><span>${n} lineup${n === 1 ? "" : "s"}</span><button class="locp" data-op="lsopen" data-b="${esc(b.id)}"${busy ? " disabled" : ""} title="Draw this run's lineups in full, with Download DK CSV">Open</button>${state}</div>`;
}

/** How many built lineups show before Show all (each drawn in full). */
export const FEW = 3;
