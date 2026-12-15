// Late Optimize (Adam 9:22-9:27 PM 12-08): the optimizer panel's late swap section. Which games have started is Adam's own mark per
// game (a game whose tip has passed is marked by default, his mark rules); the men he clicks into the working lineup stay in the
// slot they sit in, started or not; Late optimize fills only the empty slots, from games not marked started. Pure ES module (the
// browser and the server both load it): the clock is always passed in, never read here.
import { tipMs } from "./board-util.js";
import { SLOTS } from "./slots.js";

/**
 * Each game on the slate and whether it counts as started: Adam's mark when he made one (marks: { game: true | false }), else
 * started when its tip is at or before nowMs; a game with no readable tip counts as started until he marks it (fails closed,
 * said in its title). Returns { games: [{ game, started, byHim, tipKnown }], started: Set of dk_id, startedGames: [game] }.
 */
export function gameMarks(players, { marks = {}, nowMs, refMs }) {
  const byGame = new Map();
  for (const p of players ?? []) {
    if (p?.game == null) continue;
    const t = tipMs(p.tip, refMs),
      g = byGame.get(p.game) ?? { game: p.game, tip: null, tipKnown: true };
    if (t == null) g.tipKnown = false;
    else if (g.tip == null || t < g.tip) g.tip = t;
    byGame.set(p.game, g);
  }
  const games = [...byGame.values()]
    .sort((a, b) => (a.tip ?? -Infinity) - (b.tip ?? -Infinity) || a.game.localeCompare(b.game))
    .map((g) => {
      const byHim = typeof marks?.[g.game] === "boolean";
      const started = byHim ? marks[g.game] : !g.tipKnown || g.tip <= nowMs;
      return { game: g.game, started, byHim, tipKnown: g.tipKnown };
    });
  const startedGames = games.filter((g) => g.started).map((g) => g.game);
  return { games, startedGames, started: startedOfGames(players, startedGames) };
}

/** The dk_ids of every man in the named games. Pure. */
export function startedOfGames(players, games) {
  const set = new Set(games);
  return new Set((players ?? []).filter((p) => set.has(p?.game)).map((p) => p.dk_id));
}

/** The slot a lock from the player list's position tab puts a man in (Adam 9:34 PM 12-08: the SF tab locks him at SF, UTIL at
 *  UTIL); null for the ALL tab, where he takes the first slot free for him. Pure. */
export const tabSlot = (tab) => (SLOTS.includes(tab) ? SLOTS.indexOf(tab) : null);

/**
 * A lock from the player list in Late Optimize (Adam 9:34 PM 12-08): the man goes into the working lineup at slot `idx` (the
 * position tab's slot) and stays there, started or not, replacing whoever sat there; a man already in the lineup elsewhere moves
 * and his old slot opens. idx null (the ALL tab): the first empty slot he can play, in roster order, else the first one held by a
 * man Late optimize put there. The same lock on a man already at that slot takes him out. ls: { slots, userPins }; started: Set
 * of dk_id. Returns { ls, at } (at: his slot, null when taken out) or { msg } saying why not. Pure.
 */
export function lockAt(ls, player, idx, { started }) {
  const was = ls.slots.indexOf(player.dk_id);
  const can = (i) => (player.roster_positions ?? []).includes(SLOTS[i]);
  if (idx == null && was >= 0) return { ls: takeOut(ls, was), at: null };
  if (idx != null && was === idx) return { ls: takeOut(ls, was), at: null };
  if (idx != null && !can(idx))
    return {
      msg: `${player.name} cannot play ${SLOTS[idx]} (he plays ${(player.roster_positions ?? []).join(", ")}).`,
    };
  const kept = (i) => ls.userPins.includes(i) || started.has(ls.slots[i]);
  let to = idx;
  if (to == null) to = SLOTS.findIndex((_, i) => ls.slots[i] == null && can(i));
  if (to < 0) to = SLOTS.findIndex((_, i) => ls.slots[i] != null && !kept(i) && can(i));
  if (to < 0)
    return {
      msg: `No slot is free for ${player.name} (${(player.roster_positions ?? []).join(", ")}): lock him from a position tab to replace a man, or take one out.`,
    };
  const slots = ls.slots.map((id, i) => (i === to ? player.dk_id : i === was ? null : id));
  return {
    ls: { slots, userPins: [...ls.userPins.filter((i) => i !== to && i !== was), to].sort((a, b) => a - b) },
    at: to,
  };
}

/** Slot idx emptied, whoever sat there (a started man too: the working lineup is his to change). Pure. */
export function takeOut(ls, idx) {
  return { slots: ls.slots.map((id, i) => (i === idx ? null : id)), userPins: ls.userPins.filter((i) => i !== idx) };
}

/** The man in slot idx kept where he sits (a pin), so Late optimize leaves him. Pure. */
export function keepAt(ls, idx) {
  if (ls.slots[idx] == null || ls.userPins.includes(idx)) return ls;
  return { slots: ls.slots, userPins: [...ls.userPins, idx].sort((a, b) => a - b) };
}

/** What a slot holds, for its words (Adam 7:06 PM 12-14: three states only): "started" (his game has tipped, or he marked him
 *  Started), "kept" (his Lock) or "open". A slot holds only men he marked, so there is no "may change" state. v: lsView's
 *  { frozen: Set of slot index }. Pure. */
export function slotState(i, id, v) {
  if (id == null) return "open";
  return v.frozen.has(i) ? "started" : "kept";
}

/**
 * The slots a switch-on or a load starts from (Adam 7:06 PM 12-14): only the men whose game has tipped stay, as Started; every
 * other man of the lineup comes out of the slots (he locks the ones he wants). slots: dk_ids or null; tipped: Set of dk_id whose tip
 * has passed (never a man with no tip time). Returns { slots, dropped: [dk_id] } so the caller can say how many were not seated. Pure.
 */
export function seatMarked(slots, tipped) {
  const dropped = [];
  const kept = slots.map((id) => {
    if (id == null) return null;
    if (tipped.has(id)) return id;
    dropped.push(id);
    return null;
  });
  return { slots: kept, dropped };
}

/** Slot idx marked Started by hand (a man in his entered lineup the app does not know about), or back to a Lock, or cleared. ls:
 *  { slots, userPins, handStarted: [dk_id] }; mode "started" | "lock" | "clear". Pure; returns the new { slots, userPins, handStarted }. */
export function markSlot(ls, idx, mode) {
  const id = ls.slots[idx],
    hand = (ls.handStarted ?? []).filter((x) => x !== id);
  if (id == null) return { slots: ls.slots, userPins: ls.userPins, handStarted: hand };
  if (mode === "clear") return { ...takeOut(ls, idx), handStarted: hand };
  const keep = keepAt(ls, idx);
  return { slots: keep.slots, userPins: keep.userPins, handStarted: mode === "started" ? [...hand, id] : hand };
}

/** One lineup as text for DraftKings' edit screen: a line per slot, "PG Aaron Wiggins (45250251)". men: 8 rows in SLOTS order. Pure. */
export function lineupText(men) {
  return SLOTS.map((s, i) => `${s} ${men[i]?.name ?? "?"} (${men[i]?.dk_id ?? "?"})`).join("\n");
}
