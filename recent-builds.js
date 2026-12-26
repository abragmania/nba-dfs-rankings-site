// The latest build on the page (Adam, 2026-11-04; one build only since 2026-11-07): the pure parts. A build is kept with the men it
// answered with, so its cards keep drawing the figures it was built with; the server keeps only the newest per slate (slate/builds.js),
// so a new build replaces the last on the page and on disk, and only Save puts a lineup in the saved list. This file turns a finished
// build into the record it stores, and a stored record back into a build the tab draws. Browser and node both load it.
import { SLOTS } from "./slots.js?v=2bd692edbde0";
import { savedKey } from "./lineups-list.js?v=2bd692edbde0";

/** The figures of a man a card draws, as stored: scalars and short lists only (the server keeps nothing else, builds.js). */
export const ROW_KEYS = [
  "dk_id",
  "name",
  "team",
  "opponent",
  "oppText",
  "game",
  "tip",
  "positions",
  "roster_positions",
  "salary",
  "projection",
  "floor",
  "proj_own",
  "value",
  "minutes",
  "injury_status",
  "his",
  "starred",
];
/** Builds kept per slate, PER MODE: one Cash and one GPP at most. Adam 11-07 ("the only lineups that should save are the ones I press Save
 *  on") and 11-12 ("not keep any except the ones I saved"): nothing piles up beyond the latest, and only Save keeps lineups. Adam 11-14
 *  (his yes 5:14 PM ET 11-19 and 12:42 PM ET 11-20): Cash and GPP keep fully separate lineups, so a new build replaces only the last build
 *  of its own mode; a Cash build never takes GPP's built lineups away, nor the reverse. */
export const KEEP_BUILDS = 1;
// Late Optimize runs are kept as builds of mode "Late" (Adam 7:17 PM 12-14), one slot of their own beside Cash and GPP; the record's
// `late` says which board mode they were built for, with the time, the Started and Lock men and the started games (checkLate, slate/builds.js).
const BUILD_MODES = ["Cash", "GPP", "Late"];
/** The board mode a build belongs to: a Late run's own (Cash or GPP), else its mode. Pure. */
export const effMode = (b) => b?.late?.mode ?? b?.mode;
/** The number a Cash build was worked on ("projection" or "floor"), what its lineups are saved with; null for a GPP build, or one from before 12-18, which says none. Pure. */
export const builtOnOf = (b) => (effMode(b) === "Cash" ? (b?.used?.build_on ?? null) : null);
/** The newest build of each mode, newest first: what a slate keeps (an older file holding more reads as the newest of each mode only).
 *  A build of no known mode is never kept (the server refuses one, slate/builds.js checkBuild). */
export function keepRecent(list) {
  const newest = [...list].sort((a, b) => (b.built_at ?? 0) - (a.built_at ?? 0));
  return BUILD_MODES.flatMap((m) => newest.filter((b) => b.mode === m).slice(0, KEEP_BUILDS)).sort(
    (a, b) => (b.built_at ?? 0) - (a.built_at ?? 0),
  );
}

/** The keys (mode and men) of every lineup a Late Optimize build holds, each with the time of its run: a saved lineup with one of them,
 *  saved at or after that run, is a saved Late lineup (isSavedLate). Only for a lineup saved before 12-15, which has no `late` record of its
 *  own (slate/store.js): its label is read from the builds still on the page; once its build is gone it reads as its mode. Pure. */
export const lateSavedKeys = (builds) =>
  new Map(
    (builds ?? [])
      .filter((b) => b?.mode === "Late")
      .flatMap((b) => b.lineups.map((l) => [savedKey(effMode(b), l.ids), b.built_at ?? null])),
  );

/** True when saved lineup e ({ mode, ids, savedAt }) is a saved Late lineup: its men are a Late run's and it was saved at or after that run
 *  (walkthrough 12-15, fault 6: a lineup saved earlier as GPP that the run happens to match stays GPP). late: lateSavedKeys' map. Pure. */
export function isSavedLate(e, late) {
  const k = savedKey(e.mode, e.ids);
  if (!late.has(k)) return false;
  const built = late.get(k),
    at = Date.parse(e.savedAt ?? "");
  return Number.isFinite(built) && Number.isFinite(at) && at >= built;
}

/** The pins one lineup of a Late run was built under (walkthrough 12-15, fault 1): each Started and Lock man of the run at the slot he
 *  holds in the lineup as the server answered it (it seats every pin in his slot), as { dk_id: slot }, so a card, the DK file and Late
 *  swap from the card never re-seat him. null for any other build, or a Late run with no pins. Pure. */
export function latePinsOf(b, ids, slotNames = SLOTS) {
  const late = b?.late;
  if (!late || !Array.isArray(ids)) return null;
  const held = [...(late.started ?? []), ...(late.lock ?? [])].filter((id) => ids.includes(id));
  return held.length ? Object.fromEntries(held.map((id) => [id, slotNames[ids.indexOf(id)]])) : null;
}

/** Every man of a lineup pinned where he sits, as { dk_id: slot }: what a saved lineup's file and a swapped saved lineup's save send, so a
 *  saved lineup is written slot for slot (second walkthrough 12-15). Pure. */
export const pinAll = (ids, slotNames = SLOTS) => Object.fromEntries(ids.map((id, i) => [id, slotNames[i]]));

/**
 * How a card's men are seated (second walkthrough 12-15): a saved lineup is never re-seated, because the server seated it for late swap when it was
 * saved (slate/store.js seated) and its slots are what its spots and the entries file hold; a Late run's card keeps its Started and Lock
 * men in their slots; any other built card is seated by the late-swap rule. seat: panel.js lateSwapSeat; b: the card's build, null for a
 * saved lineup. Returns men -> { men, untimed }. Pure.
 */
export function cardSeat(seat, b, ids) {
  if (!b) return (men) => ({ men, untimed: [] });
  const pins = latePinsOf(b, ids);
  return pins ? (men) => seat(men, pins) : seat;
}

/** What a lineup of a Late run is saved with: the run's Started and Lock men who are in it, as { started, lock } (slate/store.js checkHeld), so
 *  its Late label and Late swap from it read its own record. late: the run's record, or a saved lineup's own; null for none. Pure. */
export function heldOf(late, ids) {
  if (!late) return null;
  const mine = (list) => (list ?? []).filter((id) => ids.includes(id));
  return { started: mine(late.started), lock: mine(late.lock) };
}

/** A saved lineup's men in the slots it was saved in: each the board's row, or, for a man who has left the slate, a stub with the name saved with
 *  the lineup, so Late swap can keep his slot and name him. Pure. */
export function savedMen(l, byId) {
  const base = l.orig ?? l.slots; // the names line up with the men as saved, not with a swap on the page
  return l.slots.map((id) => byId.get(id) ?? { dk_id: id, stale: true, name: l.names?.[base.indexOf(id)] ?? null });
}

/** A man's row cut to what is stored. */
export function compactRow(p) {
  const out = {};
  for (const k of ROW_KEYS) if (p?.[k] !== undefined) out[k] = p[k];
  return out;
}

/** A build id no other build has: the time it was made, then a few random characters. */
export const newBuildId = (now = Date.now(), rnd = Math.random) =>
  `b${now.toString(36)}${Math.floor(rnd() * 36 ** 4)
    .toString(36)
    .padStart(4, "0")}`;

/** The NO line's names a build or saved lineup keeps (Adam 4:50 PM 11-19: "NO: Boozer, Coward" in each lineup's heading, kept after
 *  the NO is cleared): each cut to 60 characters when made, so a long name never refuses a kept build or a save; null with none. */
export const noOf = (names) => {
  const out = Array.isArray(names) ? names.filter((n) => typeof n === "string" && n).map((n) => n.slice(0, 60)) : [];
  return out.length ? out : null;
};
/** The NO names a kept build or saved lineup may carry: none, or a list of at most 300 names (the one check, slate/builds.js and slate/store.js, which then keep noOf of it). */
export const NO_NAMES_RULE = '"no" must be a list of at most 300 names.';
export const noNamesOk = (v) =>
  v == null || (Array.isArray(v) && v.length <= 300 && v.every((n) => typeof n === "string"));

/**
 * A finished build as the page keeps it, from the result the panel has just made (`res.lineups`: { ids, men }) and the mode it was
 * built for. Lineups hold their ids and their frozen men; nothing else of the result is needed to draw its cards.
 */
/**
 * A built lineup's raises and cuts as kept with it: { adjusted (the total the build chose it on), rules (the names of the rules that fired, as named at the build),
 * on: "floor" when that total is of floors (a Cash run built on floors) },
 * or null when none were in force. l: an optimizer lineup (adjusted, fired ids; rows the build's result.logic, for the names) or a kept one (boost).
 */
export function boostOf(l, rows = null) {
  if (l?.boost) return l.boost;
  if (typeof l?.adjusted !== "number" || !Number.isFinite(l.adjusted)) return null;
  const names = new Map((rows ?? []).map((r) => [r.id, r.name || r.id]));
  return {
    adjusted: l.adjusted,
    rules: (l.fired ?? []).map((id) => names.get(id) ?? id),
    ...(l.adjusted_on === "floor" ? { on: "floor" } : {}), // a Cash run built on floors chose on the raised floor total
  };
}
const withBoost = (b) =>
  b ? { boost: { adjusted: b.adjusted, rules: [...b.rules], ...(b.on === "floor" ? { on: "floor" } : {}) } } : {};

export function newBuild(res, mode, now = Date.now(), id = newBuildId(now)) {
  return {
    id,
    mode,
    built_at: now,
    lineups: res.lineups.map((l) => ({ ids: [...l.ids], men: l.men ?? [], ...withBoost(boostOf(l, res.logic)) })),
    skipped: res.skipped ?? [],
    note: res.note ?? null,
    partial: res.partial ?? null,
    no: noOf(res.no),
    stamps: { pullAt: res.pullAt ?? null },
    used: res.used ?? null, // the times, figures and lists it was made with (build-stamps.js), so its cards say what changed, after a reload too (landmines 3 and 4, 12-15)
    failed: null, // { at, why } once a later build of its mode made no lineups (build-stamps.js oldLine; landmine 1, 12-15)
    rerun: res.rerun ?? null, // the build answer's seed, mode, settings and players' hash (lineup/build-route.js rerunOf; the 11-13 audit): kept with the build, never in stamps
    late: res.late ?? null,
  };
}

/** The most of a build's note the server keeps (slate/builds.js checks it). */
const NOTE_MAX = 600;
/**
 * A note cut to NOTE_MAX characters from the middle, keeping its last sentence (the result's foot notes, such as the ownership
 * no-figure count, come last) and marking the cut with "…"; a last sentence too long to keep whole leaves the head, cut and marked.
 */
export function cutNote(note) {
  const t = String(note);
  if (t.length <= NOTE_MAX) return t;
  const at = t.lastIndexOf(". ");
  const last = at >= 0 ? t.slice(at + 2) : "";
  if (!last || last.length > NOTE_MAX - 3) return `${t.slice(0, NOTE_MAX - 1)}…`;
  return `${t.slice(0, NOTE_MAX - 2 - last.length)}… ${last}`;
}

/** A build as the server stores it: each man once, in `rows`, however many lineups hold him. */
export function toRecord(b) {
  const rows = {};
  for (const l of b.lineups) for (const m of l.men ?? []) if (m?.dk_id != null) rows[m.dk_id] = compactRow(m);
  return {
    id: b.id,
    mode: b.mode,
    built_at: b.built_at,
    lineups: b.lineups.map((l) => ({ ids: [...l.ids], ...withBoost(l.boost) })),
    rows,
    skipped: (b.skipped ?? []).slice(0, 300).map((x) => (typeof x === "string" ? x.slice(0, 80) : x)),
    note: b.note == null ? null : cutNote(b.note),
    partial: b.partial ?? null,
    no: noOf(b.no),
    stamps: b.stamps?.pullAt
      ? { pullAt: { key: b.stamps.pullAt.key ?? null, label: b.stamps.pullAt.label ?? null } }
      : null,
    ...(b.rerun ? { rerun: b.rerun } : {}),
    ...(b.late ? { late: b.late } : {}),
    ...(b.used ? { used: b.used } : {}),
    ...(b.failed ? { failed: b.failed } : {}),
  };
}

/** A stored record as the page draws it: each lineup's men from the stored rows (a man with no row is left out of `men`; the
 *  card then draws him from the board). */
export function fromRecord(r) {
  return {
    id: r.id,
    mode: r.mode,
    built_at: r.built_at,
    lineups: r.lineups.map((l) => ({
      ids: [...l.ids],
      men: l.ids.map((id) => r.rows?.[id]).filter(Boolean),
      ...withBoost(l.boost),
    })),
    skipped: r.skipped ?? [],
    note: r.note ?? null,
    partial: r.partial ?? null,
    no: noOf(r.no),
    stamps: r.stamps ?? null,
    rerun: r.rerun ?? null, // an older record has none
    late: r.late ?? null, // only a Late Optimize run has one
    used: r.used ?? null, // a build from before 12-15 has none: its cards compare their own men's figures only
    failed: r.failed ?? null,
    ...(r.used_dropped ? { used_dropped: r.used_dropped } : {}),
  };
}

/** The builds on the page after a read of the server's list: the server's, newest first, with any build made here that the server
 *  does not have yet kept in front (its write is still on its way); the newest of each mode stays (keepRecent). */
export function mergeBuilds(local, server) {
  const have = new Set(server.map((b) => b.id));
  return keepRecent([...local.filter((b) => !have.has(b.id)), ...server]);
}

/** The build with this id, with lineup i taken out (a Discard); null when that was its last lineup (the build goes). */
export function withoutLineup(b, i) {
  const lineups = b.lineups.filter((_, k) => k !== i);
  return lineups.length ? { ...b, lineups } : null;
}
