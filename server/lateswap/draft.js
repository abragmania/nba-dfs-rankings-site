// New lineups for chosen names, waiting for his Confirm (Entries page). Nothing here touches a name's lineup until confirmDraft: rolls add
// versions, he shows, picks, padlocks and excludes, and Confirm puts each name's shown version on it. Pure: no DOM, no fs; the only clock is
// nowMs, passed in. runRolls is what the optimizer's worker runs (lineup/build-run.js runInWorker).
//
// saved.draft, null when there is none: { id, rev (up by one with every change), startedAt, takeOut: [dk_id], rolls (runs landed), note (why the
// last run ended early, or null), notes, names: [{ name, from (the eight it held when last rolled), locks, excludes, picked, showing (a version's
// index, or null for the lineup it holds), heldBest (the last roll found nothing better than what it holds), why (why it has no new lineup, or
// null), notes, versions: [{ lineup, proven, broke, uniqueWhy, roll }] }] }.
import { SLOTS } from "../../slots.js?v=99a4bf66b2f6";
import { partialNote } from "../lineup/build-run.js?v=99a4bf66b2f6";
import { spotModeOf } from "./board-excludes.js?v=99a4bf66b2f6";
import { readEntries } from "./entries-csv.js?v=99a4bf66b2f6";
import { contextFor, entryStatus, frozenWhy, holdsMen, nameOf, notAddableWhy, spotPins } from "./entry-state.js?v=99a4bf66b2f6";
import { canGoIn } from "./labels.js?v=99a4bf66b2f6";
import { settleLateLocks } from "./late-locks.js?v=99a4bf66b2f6";
import { lineupOf, restoreUsable, spotEntries, spotNames, unsureRowsOf, unusableIn } from "./maps.js?v=99a4bf66b2f6";
import { MAX_ROLLS, applyRoll, rollLineup } from "./reopt.js?v=99a4bf66b2f6";

const isPlain = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string";
const isTexts = (v) => Array.isArray(v) && v.every(isText);
const isFull = (l) => isTexts(l) && l.length === SLOTS.length && l.every(Boolean);
const menKey = (lineup) => [...lineup].sort().join("|");
const sameMen = (a, b) => menKey(a) === menKey(b);
const unique = (list) => [...new Set(list)];

const versionOk = (v) =>
  isPlain(v) &&
  isFull(v.lineup) &&
  [true, false, null].includes(v.proven) &&
  isTexts(v.broke) &&
  (v.uniqueWhy === null || isText(v.uniqueWhy)) &&
  Number.isInteger(v.roll);
const draftNameOk = (n) =>
  isPlain(n) &&
  isText(n.name) &&
  Array.isArray(n.from) &&
  n.from.length === SLOTS.length &&
  n.from.every((id) => id === null || isText(id)) &&
  isTexts(n.locks) &&
  isTexts(n.excludes) &&
  typeof n.picked === "boolean" &&
  typeof n.heldBest === "boolean" &&
  (n.why === null || isText(n.why)) &&
  isTexts(n.notes) &&
  Array.isArray(n.versions) &&
  n.versions.every(versionOk) &&
  (n.showing === null || (Number.isInteger(n.showing) && n.showing >= 0 && n.showing < n.versions.length));

/** Whether a stored draft is whole (slate/lateswap-store.js, which drops one that is not). */
export const draftReadable = (d) =>
  isPlain(d) &&
  isText(d.id) &&
  Number.isInteger(d.rev) &&
  isText(d.startedAt) &&
  isTexts(d.takeOut) &&
  Number.isInteger(d.rolls) &&
  (d.note === null || isText(d.note)) &&
  isTexts(d.notes) &&
  Array.isArray(d.names) &&
  d.names.length > 0 &&
  d.names.every(draftNameOk) &&
  new Set(d.names.map((n) => n.name)).size === d.names.length;

/** The version a draft name shows, or null when it shows the lineup it holds. */
export const shownVersion = (n) => (n.showing === null ? null : n.versions[n.showing]);

const refused = (saved, error) => ({ saved, notes: [], error });
/** The draft changed: the same saved file with it, its rev up by one. */
const withDraft = (saved, change) => ({ ...saved, draft: { ...saved.draft, ...change, rev: saved.draft.rev + 1 } });
const withName = (saved, name, change) =>
  withDraft(saved, { names: saved.draft.names.map((n) => (n.name === name ? { ...n, ...change } : n)) });
const NO_DRAFT = "There are no new lineups waiting.";
const missingName = (saved, name) =>
  !saved.draft
    ? NO_DRAFT
    : saved.draft.names.some((n) => n.name === name)
      ? null
      : `${JSON.stringify(name ?? null)} is not one of the lineups being re-optimized.`;

/**
 * The names that must wait for "It went through": heldNames(state, { slate, nowMs }) -> { held: [{ name, entryIds, why }], error }. DraftKings
 * may hold any of an entry's possible rows: the uploaded one, one of an earlier download (state.unsureRows, confirm-upload.js) or the last
 * download's. When two of them differ in a slot and a man in it has started, the app cannot tell who is locked there. Such a name is not
 * rolled, confirmed or changed, and all of its entries (entryIds) stay out of the next file. When the last download does not have the entry,
 * only a fresh DraftKings file settles it. error: the waiting file could not be read back, so no name can be judged.
 */
export function heldNames(state, { slate, nowMs }) {
  if (!state.pendingUpload && !state.unsureRows) return { held: [], error: null };
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { held: [], error };
  const read = state.pendingUpload ? readEntries(state.pendingUpload.text) : { ok: true, entries: [] };
  if (!read.ok)
    return {
      held: [],
      error: "The last file you downloaded could not be read back. Drop in a fresh DraftKings file first.",
    };
  const last = new Map(read.entries.map((e) => [e.entryId, e.uploaded])),
    man = new Map(); // name -> the started man that holds it, and how much it takes to settle: 0 the last file, 1 the last of several, 2 a fresh file
  for (const e of state.entries) {
    const name = state.entrySpots[e.entryId],
      older = unsureRowsOf(state, e.entryId),
      row = last.get(e.entryId);
    if (name == null || (!row && !older.length)) continue;
    const doubt = !row ? 2 : older.length ? 1 : 0;
    if (man.has(name) && man.get(name).doubt >= doubt) continue;
    const rows = [...(row ? [row] : []), ...older.toReversed(), e.uploaded];
    for (const i of SLOTS.keys()) {
      const men = unique(rows.map((r) => r[i])),
        id = men.length > 1 ? men.find((p) => p != null && frozenWhy(p, ctx, e)) : null;
      if (id == null) continue;
      man.set(name, { id, doubt });
      break;
    }
  }
  const settle = [
    ["the last", "Press It went through, or drop in a fresh DraftKings file, before changing"],
    [
      "an earlier",
      "If you uploaded the last one, press It went through; if not, drop in a fresh DraftKings file before changing",
    ],
    ["an earlier", "Drop in a fresh DraftKings file before changing"],
  ];
  return {
    held: [...man].map(([name, { id, doubt }]) => {
      const entries = spotEntries(state, name),
        since = ctx.untimed.has(id) ? "may have started" : "has started",
        [file, how] = settle[doubt];
      return {
        name,
        entryIds: entries.map((e) => e.entryId),
        why: `${nameOf(id, ctx, entries)} ${since} since ${file} file you downloaded. ${how} ${name}.`,
      };
    }),
    error: null,
  };
}

/** Why this man cannot be locked in or left out of this name, one sentence, or null. */
function manProblem(state, name, id, as, ctx, takeOut) {
  const who = nameOf(id, ctx, spotEntries(state, name));
  if (!ctx.man(id)) return `${who} is not on this slate.`;
  if (id in spotPins(state, name, ctx))
    return `${who}'s game has started or he is locked at DraftKings, so he stays in ${name} as he is.`;
  if (as === "exclude") return null;
  if (takeOut.includes(id)) return `${who} is being taken out, so he cannot be locked in ${name}.`;
  return ctx.byId.has(id)
    ? notAddableWhy(id, ctx)
    : `${who} is no longer on the newest pull, so he cannot be locked in ${name}.`;
}

/**
 * Opens the screen for the chosen names: startDraft(saved, { names, takeOut?, locks?, excludes?, replace?, slate, nowMs }) -> { saved, notes,
 * error }. takeOut: the men taken out of every one of them. locks and excludes: men set on every name; one that cannot be set on a name is in
 * notes. Each name also starts with the padlocks he had on men in its lineup. A draft already open is refused unless replace is true. Nothing
 * is rolled here.
 */
export function startDraft(saved, args) {
  const { names, takeOut = [], locks = [], excludes = [], replace = false, slate, nowMs } = args ?? {};
  if (saved.draft && replace !== true)
    return refused(saved, "You have new lineups waiting already. Confirm or discard them first.");
  if (!isTexts(names) || !names.length) return refused(saved, "Choose at least one lineup to re-optimize.");
  if (![takeOut, locks, excludes].every(isTexts))
    return refused(saved, "Men to take out, lock or exclude must be lists of DraftKings ids.");
  const { state } = saved,
    { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return refused(saved, error);
  const unknown = names.filter((n) => !spotNames(state).includes(n));
  if (unknown.length) return refused(saved, `There is no lineup called ${unknown.join(", ")}.`);
  const off = takeOut.filter((id) => !ctx.man(id));
  if (off.length) return refused(saved, `${off.join(", ")}: not on this slate, so nothing was started.`);
  const both = locks.filter((id) => excludes.includes(id));
  if (both.length)
    return refused(saved, `${both.map((id) => nameOf(id, ctx)).join(", ")}: locked and excluded at once; pick one.`);
  const notes = [];
  const allowed = (name, ids, as) =>
    ids.filter((id) => {
      const why = manProblem(state, name, id, as, ctx, takeOut);
      if (why) notes.push(why);
      return !why;
    });
  const rows = unique(names).map((name) => {
    const lineup = lineupOf(state, name),
      pins = spotPins(state, name, ctx),
      kept = (saved.keptMen?.[name] ?? []).filter(
        (id) =>
          lineup.includes(id) &&
          !(id in pins) &&
          !frozenWhy(id, ctx) &&
          !takeOut.includes(id) &&
          !excludes.includes(id),
      );
    return {
      name,
      from: [...lineup],
      locks: unique([...kept, ...allowed(name, locks, "lock")]),
      excludes: unique(allowed(name, excludes, "exclude")),
      picked: false,
      showing: null,
      heldBest: false,
      why: null,
      notes: [],
      versions: [],
    };
  });
  const draft = {
    id: `${nowMs}-${Math.random().toString(36).slice(2, 10)}`, // the clock alone repeats under a fixed test time
    rev: 1,
    startedAt: new Date(nowMs).toISOString(),
    takeOut: unique(takeOut),
    rolls: 0,
    note: null,
    notes: [],
    names: rows,
  };
  return { saved: { ...saved, draft }, notes: unique(notes), error: null };
}

/** Throws the draft away; every name keeps the lineup it holds. { saved, notes, error }. */
export const discardDraft = (saved) =>
  saved.draft ? { saved: { ...saved, draft: null }, notes: [], error: null } : refused(saved, NO_DRAFT);

/**
 * A padlock or an exclude on one draft name, or on every one with name null: setMan(saved, { name, man, as: "lock" | "exclude" | null, slate,
 * nowMs }) -> { saved, notes, error }. null clears both. The man may be one from the pool. It holds from the next roll on; no version changes.
 */
export function setMan(saved, args) {
  const { name = null, man, as = null, slate, nowMs } = args ?? {};
  if (!saved.draft) return refused(saved, NO_DRAFT);
  if (name !== null && missingName(saved, name)) return refused(saved, missingName(saved, name));
  if (!isText(man) || !man) return refused(saved, "Name the player.");
  if (!["lock", "exclude", null].includes(as)) return refused(saved, "A player can be locked, excluded or neither.");
  const { ctx, error } = contextFor(saved.state, slate, nowMs);
  if (error) return refused(saved, error);
  const notes = [];
  let set = 0;
  const names = saved.draft.names.map((n) => {
    if (name !== null && n.name !== name) return n;
    const why = as === null ? null : manProblem(saved.state, n.name, man, as, ctx, saved.draft.takeOut);
    if (why) {
      notes.push(why);
      return n;
    }
    set++;
    const without = (ids) => ids.filter((id) => id !== man);
    return {
      ...n,
      locks: [...without(n.locks), ...(as === "lock" ? [man] : [])],
      excludes: [...without(n.excludes), ...(as === "exclude" ? [man] : [])],
    };
  });
  if (!set) return refused(saved, unique(notes).join(" "));
  return { saved: withDraft(saved, { names }), notes: unique(notes), error: null };
}

/** The other name that holds these eight men, or shows them in the draft; null when none does. */
function takenBy(state, draftNames, name, lineup) {
  const held = spotNames(state).find((s) => s !== name && sameMen(lineupOf(state, s), lineup));
  if (held !== undefined) return held;
  const shown = draftNames.find(
    (n) => n.name !== name && n.showing !== null && sameMen(shownVersion(n).lineup, lineup),
  );
  return shown?.name ?? null;
}

/**
 * Shows another version of one name: showVersion(saved, { name, version (its index, or null for the lineup it holds) }) -> { saved, notes,
 * error }. Moving to a different one takes its pick off. A version another name holds or shows by now is refused.
 */
export function showVersion(saved, args) {
  const { name, version = null } = args ?? {},
    missing = missingName(saved, name);
  if (missing) return refused(saved, missing);
  const n = saved.draft.names.find((x) => x.name === name);
  if (version !== null && !(Number.isInteger(version) && version >= 0 && version < n.versions.length))
    return refused(saved, `${name} has no such version.`);
  if (version === n.showing) return { saved, notes: [], error: null };
  const other = version === null ? null : takenBy(saved.state, saved.draft.names, name, n.versions[version].lineup);
  if (other) return refused(saved, `${other} already has these same eight men.`);
  return { saved: withName(saved, name, { showing: version, picked: false }), notes: [], error: null };
}

/** Picks what one name shows, so no roll changes it, or takes the pick off: pickVersion(saved, { name, on }) -> { saved, notes, error }. */
export function pickVersion(saved, args) {
  const { name, on } = args ?? {},
    missing = missingName(saved, name);
  if (missing) return refused(saved, missing);
  if (typeof on !== "boolean") return refused(saved, "A pick is on or off.");
  return { saved: withName(saved, name, { picked: on }), notes: [], error: null };
}

/** What a roll of a name was worked out from: its lineup, its entries as DraftKings has them, and the men taken out of it. */
const baseOf = (state, name) =>
  JSON.stringify([
    lineupOf(state, name),
    spotEntries(state, name).map((e) => [e.entryId, e.uploaded]),
    unusableIn(state, name),
  ]);

/**
 * What to hand the worker: planRolls(saved, { name?, count?, variance?, board, slate, nowMs }) -> { args (runRolls'), of, id, notes, error }.
 * name: that lineup alone; without it every one he has not picked. count: versions for each, 1 to 20. variance: his GPP variance, on or off.
 * board: screen-ops.js rollBoard's answer. notes: what of his board could not be used, for landRolls.
 */
export function planRolls(saved, args) {
  const { name = null, count = 1, variance = false, board, slate, nowMs } = args ?? {};
  const fail = (error) => ({ args: null, of: 0, id: saved.draft?.id ?? null, notes: [], error });
  if (!saved.draft) return fail(NO_DRAFT);
  if (name !== null && missingName(saved, name)) return fail(missingName(saved, name));
  if (!Number.isInteger(count) || count < 1 || count > MAX_ROLLS) return fail(`Ask for 1 to ${MAX_ROLLS} lineups.`);
  if (typeof variance !== "boolean") return fail("Variance must be on or off.");
  if (board?.gap) return fail(board.gap);
  const { draft, state } = saved;
  const names = draft.names.filter((n) => (name === null || n.name === name) && !n.picked).map((n) => n.name);
  if (!names.length)
    return fail(
      name === null
        ? "Every lineup is picked, so there is nothing to roll."
        : `${name} is picked. Take the pick off to roll it again.`,
    );
  const held = heldNames(state, { slate, nowMs });
  if (held.error) return fail(held.error);
  const gpp = names.some((n) => spotModeOf(state, n) === "GPP"),
    varied = variance && board?.settingsByMode?.GPP?.variancePct > 0;
  const notes = [...(board?.notes ?? [])];
  if (variance && gpp && !varied) notes.push("Your GPP variance is 0, so these are the best by projection.");
  return {
    args: { state, draft, names, count, variance: varied, board, slate, nowMs },
    of: names.length,
    id: draft.id,
    notes,
    error: null,
  };
}

/** The most searches one Cash name's roll may take to stay off versions other names no longer show. */
const HIDDEN_TRIES = 6;

/** The state with the version a draft name shows put on it, where it can go; what the other rolls count for a Max %. */
function placed(state, name, version, takeOut, slate, nowMs) {
  if (!version) return state;
  const { lineup, proven } = version;
  return applyRoll(state, { spot: name, lineup, proven, locks: lineup, takeOut, confirmOut: true, slate, nowMs }).state;
}

/**
 * Rolls the named lineups, Cash first, then in the draft's order: runRolls({ ...planRolls' args, onProgress }) -> { done, of, results }. After
 * each name onProgress gets { done, of, result }, so a stopped run keeps those. A result is { name, base, lineups: [{ lineup, proven, broke,
 * uniqueWhy }], heldBest, why, notes }; nothing is saved (landRolls). No lineup repeats one another name holds or shows, or one this name had.
 */
export function runRolls({ state, draft, names, count, variance, board, slate, nowMs, onProgress = () => {} }) {
  const held = heldNames(state, { slate, nowMs }),
    modeOf = (name) => spotModeOf(state, name);
  if (held.error) throw new Error(held.error);
  const whyHeld = new Map(held.held.map((h) => [h.name, h.why]));
  const chosen = draft.names.filter((n) => names.includes(n.name));
  const order = [
    ...chosen.filter((n) => modeOf(n.name) === "Cash"),
    ...chosen.filter((n) => modeOf(n.name) !== "Cash"),
  ];
  // The names not rolled now stand with what they show; the others keep the lineup they hold until their turn.
  let running = draft.names
    .filter((n) => !order.includes(n))
    .reduce((s, n) => placed(s, n.name, shownVersion(n), draft.takeOut, slate, nowMs), state);
  const shown = new Map(draft.names.filter(shownVersion).map((n) => [n.name, [shownVersion(n).lineup]])),
    results = [];

  const rollOne = (n, at) => {
    const { name } = n,
      mode = modeOf(name),
      current = lineupOf(state, name),
      firstBest = mode === "Cash" && !n.versions.length && !n.heldBest;
    const none = (why) => ({ lineups: [], heldBest: false, why, notes: [] });
    if (!spotNames(state).includes(name)) return none(`${name} is no longer in your entries.`);
    if (whyHeld.has(name)) return none(whyHeld.get(name));
    // Every other name's lineup, held now, shown or rolled in this run: a name that fails keeps the one it holds.
    const others = unique([...spotNames(state), ...draft.names.map((x) => x.name)])
      .filter((other) => other !== name)
      .flatMap((other) =>
        [lineupOf(state, other), lineupOf(running, other), ...(shown.get(other) ?? [])].map((lineup) => ({
          lineup,
          mode: modeOf(other),
        })),
      )
      .filter((o) => isFull(o.lineup));
    const avoid = [
      ...(firstBest || !isFull(current) ? [] : [current]),
      ...n.versions.map((v) => v.lineup),
      ...others.filter((o) => o.mode === mode).map((o) => o.lineup),
    ];
    const once = (lineups) => [...new Map(lineups.map((l) => [menKey(l), l])).values()];
    const hidden = once(
      draft.names
        .filter((x) => x.name !== name && modeOf(x.name) === mode)
        .flatMap((x) => x.versions.map((v) => v.lineup)),
    );
    const search = (avoidSame) =>
      rollLineup(running, {
        spot: name,
        count,
        locks: n.locks,
        excludes: n.excludes,
        takeOut: draft.takeOut,
        variance: variance && mode === "GPP",
        avoid: once(avoid),
        avoidSame,
        pending: order.slice(at + 1).map((x) => x.name),
        excluded: board?.excluded ?? [],
        excludedGames: board?.excludedGames ?? null,
        settingsByMode: board?.settingsByMode ?? null,
        exposure: board?.exposure ?? null,
        slate,
        nowMs,
      });
    const worse = (a, b) =>
      a.lineups.length < b.lineups.length ||
      (a.lineups.length > 0 && a.lineups[0].broke.length > b.lineups[0].broke.length);
    // A lineup of the other mode is avoided only once a roll repeats it, so Cash is not held away from every GPP lineup by a Min unique.
    // A version another name no longer shows is avoided too, so he can go back to it, but never at the cost of a rule or of any lineup: a GPP
    // roll keeps off all of them in one search, as themselves alone, and is made again without them only when it could have cost one. Cash
    // meets them one at a time, so its lineups stay exactly those of the search it has always had.
    let r,
      usable = null;
    for (let tries = 1; ; tries++) {
      r = search(mode === "GPP" ? hidden : []);
      if (mode === "GPP" && hidden.length && (r.lineups.length < count || r.lineups.some((l) => l.broke.length))) {
        const plain = search([]);
        if (worse(r, plain)) r = plain;
      }
      const repeated = (lineup) => r.lineups.some((l) => sameMen(l.lineup, lineup));
      const taken = others.filter((o) => o.mode !== mode && repeated(o.lineup)).map((o) => o.lineup);
      if (!taken.length) {
        const lost = usable !== null && worse(r, usable);
        if (lost) r = usable;
        const old = lost || mode === "GPP" || tries >= HIDDEN_TRIES ? [] : hidden.filter(repeated);
        if (!old.length) break;
        usable = r;
        taken.push(...old);
      }
      avoid.push(...taken);
    }
    if (r.error) return none(r.error);
    const heldBest = firstBest && r.lineups.some((l) => l.current),
      lineups = r.lineups
        .filter((l) => !(firstBest && l.current))
        .map(({ lineup, proven, broke, uniqueWhy }) => ({ lineup, proven, broke, uniqueWhy }));
    const best = `${name} already holds the best lineup.`;
    return {
      lineups,
      heldBest,
      why: heldBest && !lineups.length ? best : null,
      notes: [...r.notes, ...(heldBest && lineups.length ? [best] : [])],
    };
  };

  order.forEach((n, at) => {
    const result = { name: n.name, base: baseOf(state, n.name), ...rollOne(n, at) };
    const stays = result.lineups[0] ?? shownVersion(n);
    running = placed(running, n.name, stays, draft.takeOut, slate, nowMs);
    if (result.lineups.length) shown.set(n.name, [result.lineups[0].lineup]);
    results.push(result);
    onProgress({ done: results.length, of: order.length, result });
  });
  return { done: results.length, of: order.length, results };
}

/**
 * Puts a run's results in the draft, on the saved file as read again when the run ended: landRolls(saved, { id, results, of?, reason?,
 * ceilingMs?, notes? }) -> { saved, landed: [name], dropped: [{ name, why }], error }. id: the draft the run was started from. reason: why the
 * run ended early, "stopped", "failed" or "ceiling", or null. The best of a name's new lineups is shown. A name that changed since the run
 * began, or was picked, takes nothing; a lineup another name has by now is left out; one with no new lineup keeps what it showed, with why.
 */
export function landRolls(saved, args) {
  const { id, results, of = results.length, reason = null, ceilingMs, notes = [] } = args;
  if (!saved.draft || saved.draft.id !== id)
    return {
      saved,
      landed: [],
      dropped: results.map((r) => ({
        name: r.name,
        why: "These lineups were discarded while they were being rolled.",
      })),
      error: "These lineups were discarded while they were being rolled, so nothing was kept.",
    };
  const { state } = saved,
    roll = saved.draft.rolls + 1,
    landed = [],
    dropped = [];
  let names = saved.draft.names;
  for (const r of results) {
    const n = names.find((x) => x.name === r.name);
    const put = (change) => {
      names = names.map((x) => (x === n ? { ...n, ...change } : x));
    };
    const drop = (why) => {
      dropped.push({ name: r.name, why });
      if (n && !n.picked) put({ why });
    };
    if (!n) {
      drop(`${r.name} is no longer one of the lineups being re-optimized.`);
      continue;
    }
    if (n.picked) {
      drop(`${r.name} was picked while it was being rolled, so it stays as it is.`);
      continue;
    }
    if (baseOf(state, r.name) !== r.base) {
      drop(`${r.name} changed while it was being rolled, so its new lineup was not kept. Roll it again.`);
      continue;
    }
    if (!r.lineups.length) {
      put({ why: r.why, notes: r.notes, heldBest: r.heldBest });
      continue;
    }
    const free = r.lineups.filter((l) => !takenBy(state, names, r.name, l.lineup));
    if (!free.length) {
      drop(`Another lineup now has the same eight men as the new ${r.name}. Roll it again.`);
      continue;
    }
    const lost = r.lineups.length - free.length;
    landed.push(r.name);
    put({
      from: [...lineupOf(state, r.name)],
      showing: n.versions.length,
      heldBest: r.heldBest,
      why: null,
      notes: [
        ...r.notes,
        ...(lost
          ? [`${lost} new ${lost === 1 ? "lineup was" : "lineups were"} left out: another name has the same eight men.`]
          : []),
      ],
      versions: [...n.versions, ...free.map((l) => ({ ...l, roll }))],
    });
  }
  const note = reason ? partialNote(reason, landed.length, of, ceilingMs) : null;
  return { saved: withDraft(saved, { names, rolls: roll, note, notes: unique(notes) }), landed, dropped, error: null };
}

/** The padlocks and excludes set after the shown version was rolled that it does not follow, one sentence, or null. His pick is his last word. */
function againstHisMen(n, lineup, ctx) {
  if (n.picked) return null;
  const names = (ids) => ids.map((id) => nameOf(id, ctx)).join(", ");
  const without = n.locks.filter((id) => !lineup.includes(id)),
    barred = n.excludes.filter((id) => lineup.includes(id));
  if (without.length)
    return `${names(without)} ${without.length === 1 ? "is" : "are"} locked in ${n.name} but not in the lineup shown. Roll it again, or pick this one.`;
  if (barred.length)
    return `${names(barred)} ${barred.length === 1 ? "is" : "are"} excluded from ${n.name} but in the lineup shown. Roll it again, or pick this one.`;
  return null;
}

/** One name's shown version put on it: { state, moves } or { why }, one plain sentence. */
function confirmOne(state, n, { ctx, board, takeOut, whyHeld, slate, nowMs }) {
  const { name } = n,
    { lineup, proven } = shownVersion(n);
  if (!spotNames(state).includes(name)) return { why: `${name} is no longer in your entries.` };
  if (whyHeld.has(name)) return { why: whyHeld.get(name) };
  if (lineupOf(state, name).some((id, i) => id !== n.from[i]))
    return { why: `${name} holds a different lineup than when this was rolled. Roll it again.` };
  const other = takenBy(state, [], name, lineup);
  if (other) return { why: `${other} already has these same eight men.` };
  const can = canGoIn(state, { name, lineup, slate, nowMs });
  if (!can.ok) return { why: can.why };
  const against = againstHisMen(n, lineup, ctx);
  if (against) return { why: against };
  const r = applyRoll(state, {
    spot: name,
    lineup,
    proven,
    locks: n.locks.filter((id) => lineup.includes(id)),
    takeOut,
    excluded: board?.excluded ?? [],
    noIds: board?.noIds ?? [],
    excludedGames: board?.excludedGames ?? null,
    slate,
    nowMs,
  });
  const [o] = r.outcomes;
  if (r.error || o.status === "flagged" || o.status === "confirm") return { why: r.error ?? o.reason };
  for (const e of spotEntries(r.state, name).filter(holdsMen)) {
    const s = entryStatus(e, lineup, ctx, r.state.spots[name].confirmedOut);
    if (s.status === "held") return { why: s.reasons[0] };
  }
  // A man he locked back in after taking him out earlier is his again, so the next roll may use him.
  const back = unusableIn(r.state, name).filter((id) => lineup.includes(id) && !takeOut.includes(id));
  return { state: back.reduce((s, man) => restoreUsable(s, { spot: name, man }).state, r.state), moves: o.moves };
}

/**
 * Confirm: each name's shown version replaces the lineup it holds. confirmDraft(saved, { rev?, board, places?, slate, nowMs }) -> { saved,
 * changed: [{ name, entryIds, moves: [{ slot, out, in }] }], unchanged: [name], refused: [{ name, why }], error }. Judged one name at a time,
 * each on the names before it, so one refusal never stops the others: a refused name stays in the draft with why, the rest leave it, and the
 * draft is null once empty. unchanged: he shows or picked the lineup it holds, or it is the best already. A name never given a new lineup is
 * refused, in words. rev: the draft's as he saw it; another is refused whole. places: the app's saved places by name (spots.json), whose
 * lineup for a changed name is marked seen, so it never writes over the new one.
 */
export function confirmDraft(saved, args) {
  const { rev = null, board = null, places = null, slate, nowMs } = args ?? {};
  const fail = (error) => ({ saved, changed: [], unchanged: [], refused: [], error });
  const { draft } = saved;
  if (!draft) return fail(NO_DRAFT);
  if (rev !== null && rev !== draft.rev)
    return fail("The new lineups changed since this page drew them, so nothing was replaced. Look them over again.");
  const { ctx, error } = contextFor(saved.state, slate, nowMs);
  if (error) return fail(error);
  const held = heldNames(saved.state, { slate, nowMs });
  if (held.error) return fail(held.error);
  const how = {
    ctx,
    board,
    takeOut: draft.takeOut,
    whyHeld: new Map(held.held.map((h) => [h.name, h.why])),
    slate,
    nowMs,
  };
  let state = saved.state;
  const changed = [],
    unchanged = [],
    no = [];
  for (const n of draft.names) {
    if (n.showing === null) {
      if (n.picked || n.heldBest || n.versions.length) unchanged.push(n.name);
      else no.push({ name: n.name, why: n.why ?? `${n.name} has no new lineup yet.` });
      continue;
    }
    const r = confirmOne(state, n, how);
    if (r.why) {
      no.push({ name: n.name, why: r.why });
      continue;
    }
    state = r.state;
    if (r.moves.length)
      changed.push({ name: n.name, entryIds: spotEntries(state, n.name).map((e) => e.entryId), moves: r.moves });
    else unchanged.push(n.name);
  }
  const spotSync = { ...saved.spotSync },
    pendingSync = { ...saved.pendingSync },
    keptMen = { ...saved.keptMen };
  for (const { name } of changed) {
    if (places) {
      const stamp = Object.hasOwn(places, name) ? places[name]?.assigned_at : null;
      if (stamp != null) spotSync[name] = stamp;
      else delete spotSync[name]; // a place taken back is answered by the new lineup
      delete pendingSync[name];
    }
    const stay = (keptMen[name] ?? []).filter((id) => lineupOf(state, name).includes(id));
    if (stay.length) keptMen[name] = stay;
    else delete keptMen[name];
  }
  const why = new Map(no.map((x) => [x.name, x.why])),
    left = draft.names.filter((n) => why.has(n.name)).map((n) => ({ ...n, why: why.get(n.name) }));
  const next = settleLateLocks({ ...saved, state, spotSync, pendingSync, keptMen });
  return {
    saved: left.length ? withDraft(next, { names: left }) : { ...next, draft: null },
    changed,
    unchanged,
    refused: no,
    error: null,
  };
}
