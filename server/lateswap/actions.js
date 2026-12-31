// The blunt actions on spots (entries late swap): editing a spot once covers all its entries. Pure: no DOM, no fs, no clock. Each
// returns { state, outcomes, error }: a new state in which only map 2 and the unusable marks can differ, and one outcome per spot in
// scope, { spot, entryIds, status: "changed" | "unchanged" | "flagged" | "confirm", reason, amber, moves, proven, notes, duplicate, alert }. amber means no legal
// fill came back, a lineup assigned to the spot disagrees with a started man (his exact slot always wins), or the spot is blocked: its
// entries disagree on a started man, or one holds a man or slot that cannot be read. A flagged spot is left as it was. error (a sentence) means the action could not start and nothing changed.
import { SLOTS } from "../../slots.js?v=3bb7914d49c2";
import { MAX_SPOTS } from "../../spot-name.js?v=3bb7914d49c2";
import { leftOut } from "../../lateswap.js?v=3bb7914d49c2";
import { optimize } from "../lineup/optimize.js?v=3bb7914d49c2";
import { readExposure, countLimits } from "../lineup/exposure.js?v=3bb7914d49c2";
import { lineupOf, spotEntries, spotNames, sameLineup, cleanName, unusableIn, modeFromName } from "./maps.js?v=3bb7914d49c2";
import {
  contextFor,
  nameOf,
  frozenWhy,
  notAddableWhy,
  holdsMen,
  spotBlocks,
  spotPins,
  lineupProblems,
  partLineupProblems,
  frozenProblems,
  movesBetween,
  outAlert,
  isBoardOut,
} from "./entry-state.js?v=3bb7914d49c2";
import { LS_MODES, excludedOk, excludedFor, spotModeOf, manFor, marksGap } from "./board-excludes.js?v=3bb7914d49c2";
import { inMode } from "../../mode-rows.js?v=3bb7914d49c2";
import { boostOf } from "../../recent-builds.js?v=3bb7914d49c2";

export const refused = (state, error) => ({ state, outcomes: [], error });
const idsOf = (state, spot) => spotEntries(state, spot).map((e) => e.entryId);
export const flagged = (state, spot, reason, { amber = false, proven = null, notes = [] } = {}) => ({
  spot,
  entryIds: idsOf(state, spot),
  status: "flagged",
  reason,
  amber,
  moves: [],
  proven,
  notes,
  duplicate: null,
  alert: null,
});

/** An outcome for a spot going from lineup `before` to `after`: changed, or unchanged with `reason`. alert names any man in `after` who is Out or gone. */
export function moved(
  state,
  spot,
  before,
  after,
  ctx,
  { reason = null, proven = null, notes = [], duplicate = null } = {},
) {
  const status = sameLineup(before, after) ? "unchanged" : "changed";
  return {
    spot,
    entryIds: idsOf(state, spot),
    status,
    reason: status === "unchanged" ? reason : null,
    amber: false,
    moves: movesBetween(before, after, ctx, spotEntries(state, spot)),
    proven,
    notes,
    duplicate,
    alert: outAlert(after, ctx),
  };
}

/** The ask-first outcome: nothing applied, and the same call with confirmOut: true goes ahead. */
export const confirmFirst = (state, spot, alert) => ({
  ...flagged(state, spot, alert.text, { amber: true }),
  status: "confirm",
  alert,
});

/** The alert for men in `lineup` not yet gone ahead for on this spot and not in `already`, or null. */
function askFor(state, spot, lineup, ctx, already = []) {
  const yes = Object.hasOwn(state.spots, spot) ? state.spots[spot].confirmedOut : [];
  return outAlert(
    lineup.filter((id) => !yes.includes(id) && !already.includes(id)),
    ctx,
  );
}

/** A spot's row in map 2 with a new lineup; a spot with no row gets one, with nothing recorded at upload. notes and duplicate are what
 *  this change leaves on the spot, so the next change to it clears them. Go-aheads stay for men still in the lineup; addConfirmed adds to
 *  them. When the lineup really changes, another spot's Duplicate mark naming this spot no longer holds, so it clears. */
function withLineup(state, spot, lineup, proven, { notes = [], duplicate = null, addConfirmed = [] } = {}) {
  const row = Object.hasOwn(state.spots, spot)
    ? state.spots[spot]
    : { atUpload: null, atUploadWhy: null, mode: modeFromName(spot), confirmedOut: [] };
  const confirmedOut = [...new Set([...row.confirmedOut.filter((id) => lineup.includes(id)), ...addConfirmed])];
  const spots = { ...state.spots };
  if (!sameLineup(row.lineup ?? [], lineup))
    for (const [s, r] of Object.entries(spots))
      if (s !== spot && r.duplicate?.matchedSpot === spot) spots[s] = { ...r, duplicate: null };
  spots[spot] = { ...row, lineup, proven, notes, duplicate, confirmedOut };
  return { ...state, spots };
}

/** Why this lineup cannot go on this spot now, as a sentence, or null: the spot is blocked, an entry's started man would move, or the
 *  lineup is illegal. A lineup with an empty slot (a part-filled upload going back) skips only the legality check. */
function spotRefusal(state, spot, lineup, ctx, confirmed = []) {
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return blocks.join(" ");
  const frozen = spotEntries(state, spot)
    .filter(holdsMen)
    .flatMap((e) => frozenProblems(e, lineup, ctx, confirmed));
  const legal = lineup.some((id) => id == null) ? [] : lineupProblems(lineup, ctx);
  return frozen.length || legal.length ? [...frozen, ...legal].join(" ") : null;
}

export const holds = (state, spot, id) =>
  lineupOf(state, spot).includes(id) || spotEntries(state, spot).some((e) => e.uploaded.includes(id));

/** The spots a scope names: { names } or { error }. scope = { type: "one", spot } | { type: "chosen", spots } | { type: "holding" },
 *  the last meaning every spot holding `man`. */
export function readScope(state, scope, man) {
  const all = spotNames(state);
  if (scope?.type === "holding") {
    if (man == null) return { error: "Choosing every spot holding a man needs the man." };
    const names = all.filter((s) => holds(state, s, man));
    return names.length ? { names } : { error: `No spot holds ${man}, so nothing was done.` };
  }
  const wanted = scope?.type === "one" ? [scope.spot] : scope?.type === "chosen" ? scope.spots : null;
  if (!Array.isArray(wanted) || !wanted.length)
    return { error: 'A scope is { type: "one", spot }, { type: "chosen", spots } or { type: "holding" }.' };
  const unknown = wanted.filter((s) => !all.includes(s));
  if (unknown.length) return { error: `No such spot: ${unknown.join(", ")}.` };
  return { names: all.filter((s) => wanted.includes(s)) };
}

const isMap = (v) => v != null && typeof v === "object" && !Array.isArray(v);
/** exposure as { Cash, GPP }, each mode's own set: given that way, or one flat set, which is GPP's (an older page sends only that). Pure. */
export const exposureByMode = (exposure) =>
  isMap(exposure) && Object.keys(exposure).length && Object.keys(exposure).every((k) => LS_MODES.includes(k))
    ? { Cash: exposure.Cash ?? null, GPP: exposure.GPP ?? null }
    : { Cash: null, GPP: exposure ?? null };

/** The limits across the set, each mode's own (Cash obeys its own Max % here as in the main build: question Q9, landmine 8 12-15):
 *  { byMode: { Cash, GPP }, of(spot) -> that spot's mode's } or { error }, each { mode, maxOf: Map dk_id -> most entries, pct, total }. Percent of
 *  that mode's assigned entries; only a Max binds here; optimize() refuses limits alongside pins, so the count is kept here, spot by spot.
 *  modeOf: spot -> "Cash" or "GPP". */
export function readLimits(state, exposure, ctx, modeOf) {
  const given = exposureByMode(exposure),
    byMode = {};
  for (const mode of LS_MODES) {
    const read = readExposure(given[mode]);
    if (read.error) return { error: read.error };
    const off = Object.keys(read.exposure).filter((id) => !ctx.man(id));
    if (off.length) return { error: `A Max % is set on ${off.join(", ")}, not on this slate.` };
    const total = Object.values(state.entrySpots).filter((s) => s != null && modeOf(s) === mode).length;
    const maxOf = new Map(),
      pct = new Map();
    for (const [id, l] of countLimits(read.exposure, total)) {
      if (l.minC > 0) return { error: "Only a Max % applies across a set of entries; a Min % does not." };
      maxOf.set(id, l.maxC);
      pct.set(id, l.max);
    }
    byMode[mode] = { mode, maxOf, pct, total };
  }
  return { byMode, of: (spot) => byMode[modeOf(spot)] };
}
/** "entries", or "Cash entries" where a limit is Cash's. */
const entriesWord = (limit) => (limit.mode === "Cash" ? "Cash entries" : "entries");

/** The sentences naming every man a re-fill left out for his Max % ("Left out for his Max % (allows 1 of 3 entries): A, B."); a Max that rounds
 *  down to none names him with the build's wording. barred: the men kept out for it; limit: the spot's mode's (readLimits of). */
export function maxNotes(barred, limit, ctx) {
  if (!limit || !barred.length) return [];
  const byAllowed = new Map(),
    notes = [];
  for (const id of barred) {
    const most = limit.maxOf.get(id);
    if (most === 0 && limit.pct.get(id) > 0)
      notes.push(
        `${nameOf(id, ctx)}: Max ${limit.pct.get(id)}% of ${limit.total} ${entriesWord(limit)} allows 0; he is left out.`,
      );
    else byAllowed.set(most, [...(byAllowed.get(most) ?? []), nameOf(id, ctx)]);
  }
  for (const [most, names] of byAllowed)
    notes.push(`Left out for his Max % (allows ${most} of ${limit.total} ${entriesWord(limit)}): ${names.join(", ")}.`);
  return notes;
}

/** How many of his mode's entries hold a man once this spot does: { entries, sure }. Every other spot counts with its lineup now, except a
 *  spot that will re-fill later in this action (pending): only its frozen men and the men this action locks into it (heldLater: spot -> ids)
 *  are sure, and the rest of its lineup is about to be decided, so then the count is the least it can be and sure is false. alsoHere: other
 *  spots taking this same lineup (a picked option, reopt.js); their entries count as this spot's. */
export function entriesWith(id, limits, state, spot, pending, ctx, heldLater = null, alsoHere = []) {
  const own = limits.of(spot),
    same = (s) => limits.of(s) === own,
    mine = [spot, ...alsoHere.filter(same)];
  const counts = (s) =>
    pending.includes(s)
      ? id in spotPins(state, s, ctx) || (heldLater?.get(s) ?? []).includes(id)
      : lineupOf(state, s).includes(id);
  const entries = spotNames(state)
    .filter((s) => mine.includes(s) || (same(s) && counts(s)))
    .reduce((t, s) => t + spotEntries(state, s).length, 0);
  return { entries, sure: !pending.some((s) => same(s) && !mine.includes(s)) };
}

/** The men this spot's entries would carry past their Max: a Set of dk_ids, by the spot's own mode's limits over that mode's entries
 *  (counted by entriesWith, which has the same last arguments). */
export function atLimit(limits, state, spot, pending, ctx, heldLater = null, alsoHere = []) {
  const over = ([id, most]) => entriesWith(id, limits, state, spot, pending, ctx, heldLater, alsoHere).entries > most;
  return new Set([...limits.of(spot).maxOf].filter(over).map(([id]) => id));
}

/** Each man past a Max of his once the action is done: [{ dk_id, name, entries, most, spots, mode? }] (mode "Cash" for his Cash one). Frozen men and
 *  locked backups can put him there. */
export function overMax(limits, state, ctx) {
  const out = [];
  for (const own of Object.values(limits.byMode)) {
    for (const [id, most] of own.maxOf) {
      const spots = spotNames(state).filter((s) => limits.of(s) === own && lineupOf(state, s).includes(id));
      const entries = spots.reduce((t, s) => t + spotEntries(state, s).length, 0);
      if (entries > most)
        out.push({
          dk_id: id,
          name: nameOf(id, ctx),
          entries,
          most,
          spots,
          ...(own.mode === "Cash" ? { mode: "Cash" } : {}),
        });
    }
  }
  return out;
}

/**
 * Calls optimize() for this spot, best first; { lineups: [{ ids, proven, arranged, adjusted?, boost? }], note } or { why, proven, refused? }. A throw from its last guards
 * is a flag. Under his raises and cuts (logic rules) a lineup also carries adjusted, the total the search chose it on, and boost ({ adjusted, rules: names },
 * recent-builds.js boostOf), which the re-fill's outcome and options rows show. Its lineups are choices for one entry (oneEntry), said here since before the first tip no pin tells.
 */
export function runFill(args) {
  let r;
  try {
    r = optimize({ ...args, oneEntry: true });
  } catch (e) {
    return { why: e.message, proven: null };
  }
  if (r.error) return { why: r.error, proven: null, refused: true }; // it could not start: no setting of his to blame
  if (!r.lineups.length)
    return {
      why: r.note ?? "No legal lineup came back.",
      proven: r.note?.startsWith("Search stopped") ? false : null,
      ...(r.collision ? { collision: r.collision } : {}), // a roll's: the settings that leave none (optimize avoid)
    };
  return {
    lineups: r.lineups.map((l) => {
      const boost = boostOf(l, r.logic);
      return {
        ids: l.slots.map((p) => p.dk_id),
        proven: l.proven,
        arranged: l.late_swap,
        ...(boost ? { adjusted: boost.adjusted, boost } : {}),
      };
    }),
    note: r.note,
  };
}

export const menKey = (ids) => [...ids].sort().join("|");
// The most lineups one look for a different fill asks for: one per spot a slate can hold, so every other spot's lineup can be
// passed over (a build itself may make up to MAX_COUNT, slots.js).
const MAX_LOOK = MAX_SPOTS;

/**
 * This spot's fill, not repeating a lineup another spot took in this action (Adam, 11-04). taken: men key -> spot name, kept by the caller
 * in spot order. Returns { lineup, proven, arranged, duplicate } or { why, proven }. duplicate is null, or { altered, text, matchedSpot, reason }:
 * altered true when the next-best legal lineup was taken instead, false when no different one came back and the duplicate stands.
 * Same men in other slots count as the same lineup. Frozen men hold in every lineup of the run, because the pins are the same.
 */
function fillAvoiding(args, taken) {
  const first = runFill({ ...args, settings: { ...args.settings, count: 1 } });
  if (!first.lineups) return first;
  const best = first.lineups[0],
    matchedSpot = taken.get(menKey(best.ids));
  if (matchedSpot == null)
    return {
      lineup: best.ids,
      proven: best.proven,
      arranged: best.arranged,
      boost: best.boost ?? null,
      duplicate: null,
      note: first.note,
    };
  const more = runFill({ ...args, settings: { ...args.settings, count: Math.min(MAX_LOOK, taken.size + 1) } });
  const other = more.lineups?.find((l) => !taken.has(menKey(l.ids)));
  if (other)
    return {
      lineup: other.ids,
      proven: other.proven,
      arranged: other.arranged,
      boost: other.boost ?? null,
      note: first.note,
      duplicate: { altered: true, text: "Duplicate; altered", matchedSpot, reason: null },
    };
  const reason =
    more.note ??
    more.why ??
    (taken.size >= MAX_LOOK
      ? `The best ${MAX_LOOK} lineups all match other spots.`
      : "No different legal lineup exists.");
  return {
    lineup: best.ids,
    proven: best.proven,
    arranged: best.arranged,
    boost: best.boost ?? null,
    note: first.note,
    duplicate: { altered: false, text: "Duplicate; no different legal lineup", matchedSpot, reason },
  };
}

/**
 * What one spot's re-fill hands optimize(), shared by every re-fill, the options list and the Min % costing: { args, pinned, scoreless,
 * stays, notAddable }. Frozen men are pinned to the slots their entries hold them in; nobody in `out` or `overLimit` is added; lock: men
 * who must be in it, in any open slot. games: the games Adam excluded on the Entries screen, whose men are never added (a frozen or
 * locked man stays). keep: the men Adam locked into this spot; one whose game has not started stays in the lineup, in any slot he can play
 * (question C-18, Adam's yes of 12-19: only a started man is held in a slot, and he is frozen already). seed, avoid and avoidSame: optimize()'s own, for
 * a roll (reopt.js rollLineup).
 */
export function fillArgs(
  state,
  spot,
  ctx,
  {
    out,
    lock: given = [],
    keep = [],
    mode = null,
    settings = null,
    settingsByMode = null,
    overLimit = new Set(),
    games = new Set(),
    seed = null,
    avoid = null,
    avoidSame = [],
  },
) {
  const pinned = spotPins(state, spot, ctx),
    lock = [...given];
  for (const id of keep) {
    if (id in pinned || lock.includes(id) || ctx.started.has(id) || ctx.untimed.has(id)) continue;
    lock.push(id);
  }
  // A pin with no projection still counts his salary, team, game and slot. The stand-in 0 goes only to this search, where every lineup
  // carries it alike, so it cannot change the pick; it is never stored, and spotView's total for him is missing, never zero (RULES R1).
  // A backup locked in on Adam's go-ahead is the same: he is in every lineup of the run.
  const runMode = spotModeOf(state, spot, mode);
  // The spot is scored on its own mode's thumbs and stars (Adam 1:24 PM 11-20; board-excludes.js manFor), as its totals are shown.
  const inRun = (p) => inMode(p, runMode);
  const scoreless = [...Object.keys(pinned), ...lock].filter(
    (id) => !Number.isFinite(manFor(ctx, id, runMode)?.projection),
  );
  const searchMen = [
    ...ctx.players.filter((p) => !scoreless.includes(p.dk_id)).map(inRun),
    ...scoreless.map((id) => ({ ...manFor(ctx, id, runMode), projection: 0 })),
  ];
  const stays = new Set([...Object.keys(pinned), ...lock]);
  const notAddable = new Set([...ctx.started, ...ctx.untimed]);
  const excluded = new Set(leftOut({ players: ctx.players, started: notAddable, pinned }).excluded);
  for (const id of [...out, ...overLimit]) excluded.add(id); // a man Out is left to optimize() itself, which skips him and says so
  for (const p of ctx.players) if (games.has(p.game)) excluded.add(p.dk_id);
  const excludedList = [...excluded].filter((id) => typeof id === "string" && ctx.byId.has(id) && !stays.has(id));
  return {
    pinned,
    lock,
    scoreless,
    stays,
    notAddable,
    args: {
      players: searchMen,
      mode: runMode,
      settings: { ...(settingsByMode?.[runMode] ?? settings ?? {}), pinned },
      locked: lock,
      excluded: excludedList,
      refMs: ctx.refMs,
      seed,
      avoid,
      avoidSame,
    },
  };
}

/**
 * One search with Adam's kept men in it, each in any legal slot. run(args) searches. Returns fillArgs' fields, the result as fill, and
 * keptNotes naming a kept man who could not be held because his game started or his tip is unreadable and no entry holds him.
 */
export function keptFill(state, spot, ctx, opts, run) {
  const runMode = spotModeOf(state, spot, opts.mode ?? null),
    refuse = opts.settingsByMode?.[runMode]?.refuse; // that mode's saved logic rules unreadable on the screen (screen-ops.js boardState): no search, in the board's words
  const gap = marksGap(ctx, runMode) ?? (typeof refuse === "string" ? refuse : null); // that mode's thumbs and stars unreadable: no search at all (fails closed); callers say so in words first
  if (gap) return { ...fillArgs(state, spot, ctx, opts), fill: { why: gap, proven: null }, keptNotes: [] };
  const f = fillArgs(state, spot, ctx, opts),
    fill = run(f.args),
    frozen = spotPins(state, spot, ctx),
    keptNotes = [];
  for (const id of (opts.keep ?? []).filter((k) => !(k in frozen) && (ctx.started.has(k) || ctx.untimed.has(k))))
    keptNotes.push(
      `Kept ${nameOf(id, ctx)} was not held: ${ctx.started.has(id) ? "his game started" : "his tip time is unreadable"}.`,
    );
  return { ...f, fill, keptNotes };
}

/** A fill's score as the search sees it: its men's projections in the spot's mode (manFor), a man with none counting 0 (fillArgs). */
export const fillScore = (ids, ctx, mode) =>
  ids.reduce((t, id) => {
    const v = manFor(ctx, id, mode)?.projection;
    return t + (Number.isFinite(v) ? v : 0);
  }, 0);

/**
 * Re-fills one spot: frozen men stay in the slots their entries hold them in, every other slot reopens on the newest figures, without
 * anyone in `out` or from a game in `games`. lock: men who must be in it, in any open slot; keep: Adam's locked men (fillArgs). Returns { outcome, state? }.
 */
export function refill(
  state,
  spot,
  ctx,
  {
    out,
    lock,
    keep = [],
    mode,
    settings,
    settingsByMode = null,
    overLimit,
    limit = null,
    taken,
    extra = [],
    games = new Set(),
  },
) {
  const before = lineupOf(state, spot),
    entries = spotEntries(state, spot);
  const sm = spotModeOf(state, spot, mode ?? null),
    gap = marksGap(ctx, sm) ?? settingsByMode?.[sm]?.refuse ?? null; // or that mode's saved logic rules unreadable on the screen (screen-ops.js boardState)
  if (gap) return { outcome: flagged(state, spot, gap, { amber: true, notes: extra }) };
  const { fill, scoreless, stays, notAddable, keptNotes } = keptFill(
    state,
    spot,
    ctx,
    { out, lock, keep, mode, settings, settingsByMode, overLimit, games },
    (args) => fillAvoiding(args, taken),
  );
  if (!fill.lineup)
    return {
      outcome: flagged(state, spot, `No legal fill: ${fill.why}`, { amber: true, proven: fill.proven, notes: extra }),
    };
  const bad = [
    ...entries.filter(holdsMen).flatMap((e) => frozenProblems(e, fill.lineup, ctx, lock)),
    ...lineupProblems(fill.lineup, ctx),
  ];
  if (bad.length)
    return {
      outcome: flagged(state, spot, `No legal fill: ${bad.join(" ")}`, {
        amber: true,
        proven: fill.proven,
        notes: extra,
      }),
    };
  const notes = [...extra, ...keptNotes];
  if (fill.proven === false) notes.push("The search stopped early, so this lineup is legal but not proven best.");
  if (fill.arranged === false)
    notes.push("A man's tip time is unreadable, so the open men are in plain slot order, not late-swap order.");
  const leftUntimed = [...ctx.untimed].filter((id) => !stays.has(id));
  if (leftUntimed.length)
    notes.push(`Left out of the fill, tip time unreadable: ${leftUntimed.map((id) => nameOf(id, ctx)).join(", ")}.`);
  const over = [...overLimit].filter((id) => fill.lineup.includes(id));
  if (fill.note) notes.push(fill.note); // optimize()'s own sentence: a man Out held anyway, a stopped search
  notes.push(
    ...maxNotes(
      [...overLimit].filter(
        (id) =>
          !stays.has(id) &&
          !notAddable.has(id) &&
          !fill.lineup.includes(id) &&
          ctx.byId.has(id) &&
          !isBoardOut(ctx.byId.get(id)),
      ),
      limit?.of(spot),
      ctx,
    ),
  );
  if (over.length) notes.push(`Held in this spot past his Max %: ${over.map((id) => nameOf(id, ctx)).join(", ")}.`);
  if (scoreless.length)
    notes.push(
      `No projection for ${scoreless.map((id) => nameOf(id, ctx, entries)).join(", ")}: he counts for salary, team and game, is left out of the score, and the spot's total is missing.`,
    );
  const said = fill.duplicate
    ? [
        fill.duplicate.altered
          ? `Duplicate; altered: the best fill matched ${fill.duplicate.matchedSpot}, so this is the next-best legal lineup.`
          : `Duplicate kept: this matches ${fill.duplicate.matchedSpot}. ${fill.duplicate.reason}`,
      ]
    : [];
  if (!taken.has(menKey(fill.lineup))) taken.set(menKey(fill.lineup), spot);
  const outcome = moved(state, spot, before, fill.lineup, ctx, {
    reason: "The best fill is the lineup it already had.",
    proven: fill.proven,
    notes: [...notes, ...said],
    duplicate: fill.duplicate,
  });
  if (fill.boost) outcome.boost = fill.boost; // his raises and cuts: the total the fill was chosen on and the rules that fired (the outcome row's With rules line)
  return {
    outcome,
    state: withLineup(state, spot, fill.lineup, fill.proven, {
      notes,
      duplicate: fill.duplicate,
      addConfirmed: lock.filter((id) => outAlert([id], ctx)),
    }),
  };
}

/** Writes each man past his Max onto the outcomes of the spots holding him, and onto their rows unless the spot was flagged. */
export function noteOverMax(state, outcomes, over) {
  let s = state;
  for (const o of over) {
    const text = `${o.name} is in ${o.entries} ${entriesWord(o)}, past his Max of ${o.most}.`;
    for (const out of outcomes) {
      if (!o.spots.includes(out.spot)) continue;
      out.notes = [...out.notes, text];
      if (out.status !== "flagged" && out.status !== "confirm" && Object.hasOwn(s.spots, out.spot))
        s = {
          ...s,
          spots: { ...s.spots, [out.spot]: { ...s.spots[out.spot], notes: [...s.spots[out.spot].notes, text] } },
        };
    }
  }
  return s;
}

/** The games Adam excluded, read against the slate: { games: Set, notes } or { error }. A game no man on the slate plays in is refused by
 *  name; the notes say once which games a re-fill leaves out. */
export function readGames(list, ctx) {
  if (list == null) return { games: new Set(), notes: [] };
  if (!Array.isArray(list) || !list.every((g) => typeof g === "string"))
    return { error: "Excluded games must be a list of games, like ATL@CHA." };
  const onSlate = new Set(ctx.players.map((p) => p.game));
  const unknown = list.filter((g) => !onSlate.has(g));
  if (unknown.length) return { error: `No game ${unknown.join(", ")} on this slate.` };
  return {
    games: new Set(list),
    notes: list.length
      ? [
          `Men from ${list.join(", ")} were not added: ${list.length === 1 ? "that game is" : "those games are"} excluded on this screen.`,
        ]
      : [],
  };
}

/** The men Adam locked into each spot, { spot: [dk_id] }, read for the spots in a run: { of(spot) -> ids, notes } or { error }. A man both
 *  kept in a spot of the run and taken out by it is refused with a sentence. A kept man no longer on the newest pull is not held, and named;
 *  locks saved for spots that no longer exist (allSpots) are named once. */
export function readKeep(keep, names, removing, ctx, allSpots = null) {
  if (keep == null) return { of: () => [], notes: [] };
  if (
    typeof keep !== "object" ||
    Array.isArray(keep) ||
    !Object.values(keep).every((l) => Array.isArray(l) && l.every((id) => typeof id === "string"))
  )
    return { error: "Kept men must map each spot to a list of DraftKings ids." };
  const raw = (spot) => (Object.hasOwn(keep, spot) ? keep[spot] : []);
  const notes = [];
  for (const spot of names) {
    const both = raw(spot).filter((id) => removing.includes(id));
    if (both.length)
      return {
        error: `${both.map((id) => nameOf(id, ctx)).join(", ")} ${both.length === 1 ? "is" : "are"} locked in ${spot} and also being taken out; unlock or keep, not both.`,
      };
    const off = raw(spot).filter((id) => !ctx.byId.has(id));
    if (off.length)
      notes.push(
        `Kept ${off.map((id) => nameOf(id, ctx)).join(", ")} ${off.length === 1 ? "is" : "are"} no longer on the slate, so not held in ${spot}.`,
      );
  }
  const gone = allSpots ? Object.keys(keep).filter((s) => !allSpots.includes(s) && keep[s].length) : [];
  if (gone.length)
    notes.push(
      `Locked men were saved for ${gone.join(", ")}, which ${gone.length === 1 ? "is" : "are"} no longer a spot; those locks were not used.`,
    );
  return { of: (spot) => raw(spot).filter((id) => ctx.byId.has(id)), notes };
}

/** The shared path of actions a and b; y is the backup or null. { state, outcomes, overMax, error }. */
function removeAction(
  state,
  {
    man: x,
    backup: y = null,
    scope,
    slate,
    nowMs,
    mode = null,
    settings: given = null,
    exposure = null,
    excluded: barred = null,
    excludedGames = null,
    keep = null,
    confirmOut = false,
    settingsByMode = null,
    notes: boardNotes = [],
  },
) {
  if (typeof x !== "string" || !x) return refused(state, "Say which man comes out, by DraftKings id.");
  if (y != null && y === x) return refused(state, "The man coming out and his backup are the same man.");
  const settings = given ?? {};
  if (typeof settings !== "object" || Array.isArray(settings)) return refused(state, "Settings must be an object.");
  if ("exposure" in settings)
    return refused(state, "A Max % across the set goes in exposure, not in the optimizer settings.");
  const excluded = barred ?? []; // one list, or { Cash, GPP }: each spot honours its own mode's (board-excludes.js, Adam 11-20)
  if (!excludedOk(excluded)) return refused(state, "Excluded men must be a list of DraftKings ids.");
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  const sc = readScope(state, scope, x);
  if (sc.error) return refused(state, sc.error);
  const limits = readLimits(state, exposure, ctx, (spot) => spotModeOf(state, spot, mode));
  if (limits.error) return refused(state, limits.error);
  const gm = readGames(excludedGames, ctx);
  if (gm.error) return refused(state, gm.error);
  const kept = readKeep(keep, sc.names, [x], ctx, spotNames(state));
  if (kept.error) return refused(state, kept.error);
  const extra = [...boardNotes, ...gm.notes, ...kept.notes];
  const backup = {
    x,
    y,
    yWhy: y == null ? null : notAddableWhy(y, ctx),
    yAlert: y == null || confirmOut ? null : outAlert([y], ctx),
  };
  let s = state;
  const outcomes = [],
    taken = new Map(); // spots go in map order, so the same action repeats exactly
  for (const [k, spot] of sc.names.entries()) {
    const pending = sc.names.slice(k + 1).filter((later) => !removeRefusal(s, later, ctx, backup)); // a spot that will not re-fill keeps its lineup, and counts whole
    const r =
      removeRefusal(s, spot, ctx, backup) ??
      refill(s, spot, ctx, {
        out: new Set([...unusableIn(s, spot), ...excludedFor(excluded, spotModeOf(s, spot, mode)), x]),
        lock: y == null ? [] : [y],
        keep: kept.of(spot),
        mode,
        settings,
        settingsByMode,
        extra,
        limit: limits,
        overLimit: atLimit(limits, s, spot, pending, ctx),
        taken,
        games: gm.games,
      });
    outcomes.push(r.outcome);
    if (r.state) s = r.state;
    if (r.outcome.status === "changed")
      s = { ...s, unusable: { ...s.unusable, [spot]: [...new Set([...unusableIn(s, spot), x])] } }; // only the spots this action changed
  }
  const over = overMax(limits, s, ctx);
  return { state: noteOverMax(s, outcomes, over), outcomes, overMax: over, error: null };
}

/** Why this spot will not re-fill in actions a and b, as { outcome }, or null when it will. */
function removeRefusal(state, spot, ctx, { x, y, yWhy, yAlert }) {
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return { outcome: flagged(state, spot, blocks.join(" "), { amber: true }) };
  const stuck = spotEntries(state, spot).find((e) => e.uploaded.includes(x) && frozenWhy(x, ctx, e));
  if (stuck)
    return {
      outcome: flagged(
        state,
        spot,
        `${nameOf(x, ctx, [stuck])} cannot come out of ${spot}: ${frozenWhy(x, ctx, stuck)}.`,
      ),
    };
  if (y == null && !holds(state, spot, x)) {
    const same = lineupOf(state, spot);
    return { outcome: moved(state, spot, same, same, ctx, { reason: `${spot} does not hold ${nameOf(x, ctx)}.` }) };
  }
  if (y != null && unusableIn(state, spot).includes(y))
    return {
      outcome: flagged(
        state,
        spot,
        `${nameOf(y, ctx)} was taken out of ${spot} earlier in this session, so he cannot be its backup.`,
      ),
    };
  if (yWhy) return { outcome: flagged(state, spot, yWhy) };
  if (yAlert) return { outcome: confirmFirst(state, spot, yAlert) };
  return null;
}

/**
 * a. Remove X and re-optimize. args: { man, scope, slate, nowMs, mode?, settings?, exposure?, excluded? }. mode defaults to the spot row's
 * mode. settings go to optimize() as they are (minSalary, teamMax, maxTotalOwn, lowOwned, maxSteps). exposure is { Cash, GPP }, each { dk_id: { max } } in
 * percent of that mode's assigned entries (one flat set is GPP's), default none; a man past his Max when it is done is in the result's overMax and noted on his spots. excluded is
 * the men already excluded on the board. X stays unusable for later re-fills of each spot this changed, and only those: a removal never
 * carries to a spot outside the scope, and { type: "holding" } is the explicit choice of every spot holding him. An empty scope is refused.
 */
export function removeAndReoptimize(state, args) {
  const { backup: _ignored, ...rest } = args ?? {};
  return removeAction(state, rest);
}

/** b. Remove X, lock backup Y into every spot in scope, re-optimize the rest. Same args as a, plus backup and confirmOut. A spot in a chosen
 *  scope that does not hold X still takes Y. A backup who is Out or gone and has not started asks first: status "confirm", and the same call
 *  with confirmOut: true goes ahead. */
export function removeAndLockBackup(state, args) {
  if (typeof args?.backup !== "string" || !args.backup)
    return refused(state, "Say who the backup is, by DraftKings id.");
  return removeAction(state, args);
}

/** True when every entry with men has inId in slot i in the file: going back there is never an addition. */
const isBackInSlot = (entries, i, inId) => entries.length > 0 && entries.every((e) => e.uploaded[i] === inId);

/** Why this one-slot swap cannot be made, as a sentence, or null. i: slot index; inId: the man going in. */
function swapProblem(state, spot, i, inId, ctx) {
  const entries = spotEntries(state, spot).filter(holdsMen),
    lineup = lineupOf(state, spot);
  if (!isBackInSlot(entries, i, inId)) {
    const held = entries.find((e) => e.uploaded[i] != null && frozenWhy(e.uploaded[i], ctx, e));
    if (held)
      return `${nameOf(held.uploaded[i], ctx, [held])} stays at ${SLOTS[i]}: ${frozenWhy(held.uploaded[i], ctx, held)}.`;
    const cannot = notAddableWhy(inId, ctx);
    if (cannot) return cannot;
  }
  const at = lineup.indexOf(inId);
  if (at >= 0) return `${nameOf(inId, ctx, entries)} is already in ${spot} at ${SLOTS[at]}.`;
  const legal = partLineupProblems(
    lineup.map((id, k) => (k === i ? inId : id)),
    ctx,
  ); // a part-filled spot is completed one man at a time
  return legal.length ? legal.join(" ") : null;
}

/** c. Hand swap: args { spot, slot, inId, confirmOut?, slate, nowMs }; whoever is in that slot of that spot comes out, inId goes in. A man
 *  Out or gone who has not started asks first: status "confirm", and the same call with confirmOut: true goes ahead. */
export function handSwap(state, args) {
  const { spot, slot, inId, confirmOut = false, slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  const i = SLOTS.indexOf(slot);
  if (i < 0) return refused(state, `${JSON.stringify(slot ?? null)} is not a roster slot.`);
  if (typeof inId !== "string" || !inId) return refused(state, "Say which man goes in, by DraftKings id.");
  const sc = readScope(state, { type: "one", spot });
  if (sc.error) return refused(state, sc.error);
  const before = lineupOf(state, spot);
  if (before[i] === inId)
    return {
      state,
      outcomes: [moved(state, spot, before, before, ctx, { reason: `${nameOf(inId, ctx)} is already at ${slot}.` })],
      error: null,
    };
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return { state, outcomes: [flagged(state, spot, blocks.join(" "), { amber: true })], error: null };
  const problem = swapProblem(state, spot, i, inId, ctx);
  if (problem) return { state, outcomes: [flagged(state, spot, problem)], error: null };
  const ask = isBackInSlot(spotEntries(state, spot).filter(holdsMen), i, inId)
    ? null
    : askFor(state, spot, [inId], ctx);
  if (ask && !confirmOut) return { state, outcomes: [confirmFirst(state, spot, ask)], error: null };
  const after = before.map((id, k) => (k === i ? inId : id));
  const notes = unusableIn(state, spot).includes(inId)
    ? [
        `${nameOf(inId, ctx)} was taken out earlier in this session; the next re-optimize takes him out of ${spot} again.`,
      ]
    : [];
  return {
    state: withLineup(state, spot, after, null, { notes, addConfirmed: ask ? [inId] : [] }),
    outcomes: [moved(state, spot, before, after, ctx, { notes })],
    error: null,
  };
}

/** d. Reset spots to what they held at upload: args { scope, man?, confirmOut?, slate, nowMs } (man for a "holding" scope). X stays unusable.
 *  Flagged amber and left as it was, the way assignLineup does it: a spot that held nothing at upload, one that is blocked, or one where
 *  going back would move a started man in any of its entries. A man coming back who is now Out or gone asks first, status "confirm". A
 *  spot already as uploaded keeps its proven, notes and duplicate. */
export function resetSpots(state, args) {
  const { scope, man = null, confirmOut = false, slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  const sc = readScope(state, scope, man);
  if (sc.error) return refused(state, sc.error);
  let s = state;
  const outcomes = sc.names.map((spot) => {
    const held = Object.hasOwn(s.spots, spot) ? s.spots[spot].atUpload : null;
    if (!held)
      return flagged(
        s,
        spot,
        (Object.hasOwn(s.spots, spot) ? s.spots[spot].atUploadWhy : null) ?? `${spot} held nothing at upload.`,
        { amber: true },
      );
    const before = lineupOf(s, spot);
    if (sameLineup(before, held))
      return moved(s, spot, before, held, ctx, { reason: "It is already as uploaded.", proven: s.spots[spot].proven });
    const ask = askFor(s, spot, held, ctx, before);
    const refusal = spotRefusal(s, spot, held, ctx, ask ? ask.men.map((m) => m.dk_id) : []);
    if (refusal) return flagged(s, spot, refusal, { amber: true });
    if (ask && !confirmOut) return confirmFirst(s, spot, ask);
    s = withLineup(s, spot, [...held], null, { addConfirmed: ask ? ask.men.map((m) => m.dk_id) : [] });
    return moved(s, spot, before, held, ctx);
  });
  return { state: s, outcomes, error: null };
}

/**
 * Map 2 only: a build or saved lineup assigned to a spot. args { spot, lineup (8 dk_ids in SLOTS order), proven?, confirmOut?, slate, nowMs }.
 * Every entry in the spot is checked against its own uploaded lineup first: frozen men in the exact same slots, no started man added. A
 * spot with no row yet gets one. No entry's spot changes. { state, outcomes, error } like the actions; a failure is a flagged outcome. A
 * lineup holding a man who is Out or gone from the board and has not started is not applied: the outcome has status "confirm" and an
 * alert naming him, and the same call with confirmOut: true goes ahead, its outcome still carrying the alert. A man already gone ahead for
 * on this spot does not ask again. Questionable does not count.
 */
export function assignLineup(state, args) {
  const { spot: rawSpot, lineup, proven = null, confirmOut = false, slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(state, error);
  const spot = cleanName(rawSpot);
  if (spot == null) return refused(state, `${JSON.stringify(rawSpot ?? null)} is not a usable spot name.`);
  if (!Array.isArray(lineup) || lineup.length !== SLOTS.length || !lineup.every((id) => typeof id === "string" && id))
    return refused(state, `A lineup is ${SLOTS.length} DraftKings ids in slot order.`);
  if (![true, false, null].includes(proven)) return refused(state, "Proven must be true, false or null.");
  const before = lineupOf(state, spot);
  const ask = askFor(state, spot, lineup, ctx);
  const named = ask ? ask.men.map((m) => m.dk_id) : [];
  const confirmed = [...named, ...(Object.hasOwn(state.spots, spot) ? state.spots[spot].confirmedOut : [])];
  const refusal = spotRefusal(state, spot, lineup, ctx, confirmed);
  if (refusal) return { state, outcomes: [flagged(state, spot, refusal, { amber: true })], error: null };
  if (ask && !confirmOut) return { state, outcomes: [confirmFirst(state, spot, ask)], error: null };
  return {
    state: withLineup(state, spot, [...lineup], proven, { addConfirmed: named }),
    outcomes: [moved(state, spot, before, lineup, ctx, { reason: "The spot already holds this lineup.", proven })],
    error: null,
  };
}

/** The pins a build for this spot must carry: { pinned: { dk_id: slot } } or { error }. */
export function pinsForSpot(state, args) {
  const { spot, slate, nowMs } = args ?? {};
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { error };
  if (!spotNames(state).includes(spot)) return { error: `No such spot: ${JSON.stringify(spot ?? null)}.` };
  const blocks = spotBlocks(state, spot, ctx);
  if (blocks.length) return { error: blocks.join(" ") };
  return { pinned: spotPins(state, spot, ctx) };
}
