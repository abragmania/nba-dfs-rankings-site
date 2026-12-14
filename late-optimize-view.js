// The Late Optimize section's markup (Adam 9:22-9:34 PM 12-08; drawn by lateswap-panel.js in the optimizer panel, and its lock in the
// player list's rows): the heading with Clear, one line saying how it works, a started switch per game, the 8 slots (locked because his
// game started, locked by him, put there by Late optimize, or open), the lineup count and Settings on/off, and the list of the lineups
// Late optimize made. Pure strings, tested in node (tests/late_optimize.test.mjs).
import { esc, ICON, money } from "./board-util.js";
import { SLOTS } from "./slots.js";
import { cardRowHtml, shortName } from "./card-row.js";
import { slotState, tabSlot } from "./late-optimize.js";

/** The one line under the heading: how the section works, in plain words. */
export const HOW =
  "Lock men from a position tab (SF tab: he is your SF). Late optimize fills the open slots from games not started.";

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
    const title = move
      ? `Locked at ${SLOTS[at]}: lock him at ${here} instead`
      : `Locked at ${SLOTS[at]}${state === "started" ? " (his game is marked started)" : ""}: press to take him out`;
    return `<button class="lslk on${state === "started" ? " frz" : ""}" data-lslock="${esc(p.dk_id)}" title="${title}">${ICON.lock}<i>${SLOTS[at]}</i></button>`;
  }
  if (state === "filled")
    return `<button class="lslk fill" data-lslock="${esc(p.dk_id)}" title="Late optimize put ${name} at ${SLOTS[at]}: press to lock him ${here && idx !== at ? `at ${here}` : "there"}">${ICON.lock}<i>${SLOTS[at]}</i></button>`;
  return `<button class="lslk" data-lslock="${esc(p.dk_id)}" title="Lock ${name} ${here ? `at ${here}` : "in the first slot free for him"}">${ICON.lock}</button>`;
}

/** One slot row of the section. */
function slotRow(i, p, v, dash, colourOf) {
  const slot = SLOTS[i];
  const out = (title) =>
    `<button class="unpin" data-op="lsout" data-i="${i}"${v.busy ? ` disabled title="A build is running"` : ` title="${esc(title)}"`}>${ICON.lock}<i>×</i></button>`;
  if (p === undefined)
    return cardRowHtml({ slot, p, dash, cls: "lslot open", ctl: "", emptyLabel: "Open: Late optimize fills it" });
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
  const state = slotState(i, p.dk_id, v);
  if (state === "filled") {
    const keep = `<button class="lskeep" data-op="lskeep" data-i="${i}"${v.busy ? ` disabled title="A build is running"` : ` title="Lock ${esc(p.name)} at ${slot}"`}>${ICON.lock}</button>`;
    return cardRowHtml({
      slot,
      p,
      dash,
      colourOf,
      cls: "lslot",
      note: "open: may change",
      attrs: ` title="Put here by Late optimize: the next run may change him"`,
      ctl: keep,
    });
  }
  const started = state === "started";
  const why = started
    ? `Locked at ${slot}: his game is marked started. × takes him out`
    : `Locked at ${slot} by you. × takes him out`;
  return cardRowHtml({
    slot,
    p,
    dash,
    colourOf,
    cls: `lslot ${started ? "frz" : "pnd"}`,
    note: started ? "locked · started" : "locked",
    attrs: ` title="${esc(why)}"`,
    ctl: out(why),
  });
}

/** The started switch per game: a pressed game's men leave the pool for open slots (a man locked in the lineup stays). */
export function gamesHtml(v) {
  const one = (g) => {
    const title = `${g.started ? "Marked started: its men are not added" : "Not started: its men can fill open slots"}${g.byHim ? " (your mark)" : g.tipKnown ? " (by its tip time)" : " (no tip time: marked started until you change it)"}. Press to change.`;
    return `<button class="lg${g.started ? " on" : ""}" data-op="lsgame" data-g="${esc(g.game)}" aria-pressed="${g.started}" title="${title}">${g.started ? "✓ " : ""}${esc(g.game)}</button>`;
  };
  return `<div class="logames"><span>Started</span>${(v.games ?? []).map(one).join("")}</div>`;
}

/** The lineup count and the Settings on/off switch, beside Late optimize. */
export function controlsHtml(count, plain, bad = null) {
  const set = plain
    ? "Settings off: top projections, only your locks, the started games and the cap"
    : "Settings on: your Build settings, locks, excludes, NO list and Min % / Max % apply";
  return (
    `<div class="loctl"><label>Lineups<button class="lostep" data-op="lscount" data-s="-1" aria-label="One fewer lineup">−</button><input data-lscount value="${esc(count)}" inputmode="numeric" autocomplete="off"${bad ? ` class="bad" title="${esc(bad)}"` : ""}><button class="lostep" data-op="lscount" data-s="1" aria-label="One more lineup">+</button></label>` +
    `<button class="loset${plain ? " off" : ""}" data-op="lsplain" aria-pressed="${!plain}" title="${set}. Press to switch.">Settings ${plain ? "off" : "on"}</button></div>`
  );
}

/** The section's heading, how-to line, games, slots and totals; v from lsView, `asOf` the time it reads as now. */
export function sectionHtml(P, c, v, { dash, capLine, asOf, savedLocks }) {
  const filled = v.men.filter((p) => p !== undefined);
  const head = `<div class="luh lohd"><span>Late Optimize</span><span class="lor">${asOf}<button class="loclr" data-op="lsclear"${v.busy || !filled.length ? " disabled" : ""} title="Empty every slot, locked men too">Clear</button></span></div>`;
  const key = `<div class="lokey"><span class="k frz">Locked · started</span><span class="k pnd">Locked by you</span><span class="k" title="Late optimize's pick: the next run may change him; its lock keeps him">May change</span></div>`;
  return (
    `${head}<div class="lohow">${HOW}</div>${key}${gamesHtml(v)}${SLOTS.map((_, i) => slotRow(i, v.men[i], v, dash, c.colourOf)).join("")}` +
    capLine(filled, { dash }) +
    (P.ls.plain ? "" : savedLocks) +
    controlsHtml(P.lsCount ?? 5, P.ls.plain === true, P.lsCountBad ?? null)
  );
}

/** The lineups Late optimize made, best first: each a row that loads it into the working lineup, and Copy (one line per slot, for
 *  DraftKings' edit screen). Its heading says the mode and whether settings were on. byId: the board's rows now. */
export function resultsHtml(res, byId) {
  if (!res?.lineups.length) return "";
  const n = res.lineups.length,
    pins = new Set(Object.keys(res.pinned ?? {}));
  const head = `<div class="lorh"><b>${n} lineup${n === 1 ? "" : "s"}</b><span>${esc(res.mode)} · Settings ${res.plain ? "off" : "on"}${res.kept ? " · from an earlier run" : ""}</span></div>`;
  const row = (l, i) => {
    const added = l.ids
      .filter((id) => !pins.has(id))
      .map((id) => shortName(byId.get(id)?.name ?? l.slots.find((m) => m.dk_id === id)?.name ?? id));
    const proj = typeof l.projection === "number" ? l.projection.toFixed(1) : "—",
      sal = typeof l.salary === "number" ? money(l.salary) : "—";
    return `<div class="lorow${i === res.idx ? " on" : ""}"><button class="lopick" data-op="lspage" data-i="${i}" title="Put lineup ${i + 1} in the working lineup"><b>${i + 1}</b><span class="lop">${proj}</span><span class="los">${sal}</span><span class="lon">${esc(added.join(", ") || "no change")}</span></button><button class="locp" data-op="lscopy" data-i="${i}" title="Copy lineup ${i + 1} for DraftKings: one line per slot, name and id">Copy</button></div>`;
  };
  return `<div class="lores">${head}${res.lineups.map(row).join("")}</div>`;
}
