// Late Optimize's fill rule on the server (Adam 9:22-9:34 PM 12-08, 12:26 PM 12-19): the Started men (pins) stay in their slots, whatever
// their game; his Lock men (lateLocks) are in every lineup at whatever spot works; every other man of a game Adam marked started leaves the
// pool; the rest is filled from the men left. With Settings off the build reads none of his settings or selections: only the pins, the Lock
// men, the started marks and the cap. Pure (no file, network or clock: now is passed in), so the rule is tested directly (tests/late_optimize.test.mjs).
import { startedSplit, leftOut } from "../../lateswap.js?v=71fdfb0c12c8";
import { startedOfGames } from "../../late-optimize.js?v=71fdfb0c12c8";
import { SLOTS } from "../../slots.js?v=71fdfb0c12c8";

/**
 * Reads a late swap request's own fields: body.startedGames (the games he marked started: a list of the slate's game names; absent
 * means the clock decides, as a tool's late swap build does) and body.plain (Settings off: true or false). Returns { error } or
 * { startedGames: [game] | null, plain }.
 */
export function readLateBody(body, players, lateSwap) {
  const sg = body?.startedGames,
    plain = body?.plain;
  if (!lateSwap && (sg != null || plain != null))
    return { error: "Started games and Settings off are used only in late swap mode." };
  if (plain != null && typeof plain !== "boolean") return { error: '"plain" must be true or false.' };
  if (sg == null) return { startedGames: null, plain: plain === true };
  if (!Array.isArray(sg) || !sg.every((g) => typeof g === "string"))
    return { error: "Started games must be a list of the slate's games, like BOS@ATL." };
  const games = new Set((players ?? []).map((p) => p?.game).filter(Boolean));
  const unknown = sg.filter((g) => !games.has(g));
  if (unknown.length)
    return {
      error: `${unknown.join(", ")} ${unknown.length === 1 ? "is not a game" : "are not games"} on this slate.`,
    };
  return { startedGames: [...new Set(sg)], plain: plain === true };
}

/**
 * Reads a late swap request's Lock men: body.lateLocks, a list of dk_ids on the slate, each once and none of them pinned, at most a lineup's
 * worth with the pins; absent is none. pinned: the request's pins as sent. Returns { error } or { lateLocks: [dk_id] }.
 */
export function readLateLocks(body, players, lateSwap, pinned) {
  const ids = body?.lateLocks;
  if (ids == null) return { lateLocks: [] };
  if (!lateSwap) return { error: "Late Locks are used only in late swap mode." };
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string"))
    return { error: "Late Locks must be a list of DraftKings ids." };
  const byId = new Map((players ?? []).map((p) => [p.dk_id, p])),
    name = (id) => byId.get(id)?.name ?? id.slice(0, 40);
  const unknown = ids.filter((id) => !byId.has(id));
  if (unknown.length)
    return { error: `Lock ${unknown.map(name).join(", ")} ${unknown.length === 1 ? "is" : "are"} not on this slate.` };
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice !== undefined) return { error: `${name(twice)} is listed twice among the Late Locks.` };
  const both = ids.filter((id) => Object.hasOwn(pinned ?? {}, id));
  if (both.length)
    return { error: `${both.map(name).join(", ")} cannot be both Started in a spot and a Lock at any spot.` };
  const held = ids.length + Object.keys(pinned ?? {}).length;
  if (held > SLOTS.length)
    return { error: `A lineup holds ${SLOTS.length} men; this run has ${held} Started and Lock men.` };
  return { lateLocks: [...ids] };
}

/**
 * After the late swap NO list (no-list.js noForBuild): a Min % or Max % on a man it left out cannot bind (he is in no lineup), so it
 * is set aside for this fill and named, never a refusal of the whole run (code review 12-08). before: the excluded ids the list was
 * given; after: its answer's. Returns { exposure, dropped: [name] }; anything not a set of limits goes on as given.
 */
export function afterNoList({ players, exposure, before, after }) {
  if (!exposure || typeof exposure !== "object" || Array.isArray(exposure)) return { exposure, dropped: [] };
  const was = new Set(before),
    out = new Set(after.filter((id) => !was.has(id)));
  const ids = Object.keys(exposure).filter((id) => out.has(id));
  if (!ids.length) return { exposure, dropped: [] };
  const rest = Object.fromEntries(Object.entries(exposure).filter(([id]) => !out.has(id)));
  return {
    exposure: Object.keys(rest).length ? rest : null,
    dropped: ids.map((id) => players.find((p) => p.dk_id === id)?.name ?? `DraftKings id ${id}`),
  };
}

/** The settings a Settings-off fill runs with: the lineup count, the number it builds on (the switch on that same row) and the pins, nothing else of his. */
export const plainSettings = (settings, pinned) => ({
  ...(settings?.count != null ? { count: settings.count } : {}),
  ...(settings?.buildOn != null ? { buildOn: settings.buildOn } : {}),
  pinned: pinned ?? {},
});

/**
 * The late fill's locks, excludes and Min % / Max % from his own (or none with plain). started: the men of startedGames and of every
 * game whose tip has passed, or by the clock alone when that is null (nowMs, refMs). A man of a started game who is not pinned is left out (a saved lock on him is named in
 * dropped_locks); a pin beats a saved exclude (named in pinned_not_excluded). A Min % or Max % on a pinned man (he is in every
 * lineup) or on a man left out (he can be in none) cannot bind and is set aside for this fill, named in limits_dropped, never refused.
 * lateLocks: his Lock men, added to `locked` with Settings on and off; each beats an exclude and a limit as a pin does. One whose game has
 * started can be neither dropped nor added in silence: { error } names him, and the page, its clock past the tip, draws him Started.
 * Returns { locked, excluded, exposure, lateOut }, or { error }.
 */
export function lateFill({
  players,
  pinned = {},
  lateLocks = [],
  startedGames = null,
  nowMs,
  refMs,
  locked = [],
  excluded = [],
  exposure = null,
  plain = false,
}) {
  const split = startedSplit(players, { nowMs, refMs }),
    noTip = new Set(split.untimed.map((p) => p.dk_id));
  // His started games, plus every man whose tip has truly passed, whatever the page sent: a "not started" mark ends at the tip (landmine 2, 12-15).
  const tipped = [...split.started].filter((id) => !noTip.has(id));
  const started = startedGames ? new Set([...startedOfGames(players, startedGames), ...tipped]) : split.started;
  const nameOf = (id) => players.find((p) => p.dk_id === id)?.name ?? `DraftKings id ${id}`;
  const begun = lateLocks.filter((id) => started.has(id));
  if (begun.length)
    return {
      error: `${begun.map(nameOf).join(", ")}: the game has started, so ${begun.length === 1 ? "he" : "they"} cannot be a Lock at any spot. Check ${begun.length === 1 ? "his DraftKings spot" : "their DraftKings spots"} and run Late optimize again.`,
    };
  const held = plain ? [] : locked,
    saved = plain ? [] : excluded;
  const lo = leftOut({ players, started, pinned, locked: held });
  const out = new Set(lo.excluded),
    pinIds = new Set([...Object.keys(pinned), ...lateLocks]); // the men in every lineup, at their spots or any
  const nextLocked = [...new Set([...held.filter((id) => !out.has(id)), ...lateLocks])];
  const unexcluded = saved.filter((id) => pinIds.has(id));
  const nextExcluded = [...new Set([...saved, ...lo.excluded])].filter((id) => !pinIds.has(id));
  const lim = !plain && exposure && typeof exposure === "object" && !Array.isArray(exposure) ? exposure : null;
  const setAside = lim ? Object.keys(lim).filter((id) => pinIds.has(id) || out.has(id)) : [];
  // Anything that is not a set of limits goes on as given, so the optimizer refuses it in its own words (never dropped here).
  const nextExposure = plain
    ? null
    : lim
      ? Object.fromEntries(Object.entries(lim).filter(([id]) => !setAside.includes(id)))
      : exposure;
  const lateOut = {
    now_ms: nowMs,
    started_games: startedGames,
    plain,
    dropped_locks: lo.droppedLocks,
    pinned_not_excluded: unexcluded,
    limits_dropped: setAside.map(nameOf),
  };
  return {
    locked: nextLocked,
    excluded: nextExcluded,
    exposure: lim && !Object.keys(nextExposure).length ? null : nextExposure,
    lateOut,
  };
}
