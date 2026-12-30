// The Entries page's operations on the saved wrapper (slate/entries-route.js calls them; new lineups waiting for Confirm are draft.js). Pure:
// no fs, no clock. Each takes (saved, body, env) and returns { saved, error, ... }: error is one plain sentence and then saved is the one
// given, unchanged. env: { slate, nowMs, places, placeRows, lineups, hold }: places are the app's saved places that hold a lineup
// (spots.json, by name), placeRows all of them, lineups the saved lineups (store.js readLineups), hold the names whose place was taken back.
// placeWrites [{ name, lineupId }] is what the route writes to spots.json before the state. Naming entries never touches a lineup, and
// putting a lineup in a name never touches which entries it has.
import { gppNumber, planInOrder } from "../../assign-order.js?v=c05aa6d49200";
import { cleanSpotName } from "../../spot-name.js?v=c05aa6d49200";
import { assignLineup } from "./actions.js?v=c05aa6d49200";
import { manFor, spotModeOf } from "./board-excludes.js?v=c05aa6d49200";
import { confirmUpload, noteExport, waitingRows } from "./confirm-upload.js?v=c05aa6d49200";
import { heldNames } from "./draft.js?v=c05aa6d49200";
import { contextFor, frozenWhy, nameOf, outAlert, spotPins } from "./entry-state.js?v=c05aa6d49200";
import { exportAll, exportChanged, uploadFileName } from "./export.js?v=c05aa6d49200";
import { canGoIn, nameLineups, splitNames, swapLineups } from "./labels.js?v=c05aa6d49200";
import { landLateLocks, settleLateLocks } from "./late-locks.js?v=c05aa6d49200";
import {
  dropRows,
  lineupOf,
  moveEntries,
  sameLineup,
  settleRows,
  spotEntries,
  spotNames,
  unsureRowsOf,
} from "./maps.js?v=c05aa6d49200";
import { totalsOf } from "./reopt.js?v=c05aa6d49200";
import { manView, mapFp } from "./screen-model.js?v=c05aa6d49200";
import { applyOp, uploadText } from "./screen-ops.js?v=c05aa6d49200";

const no = (saved, error) => ({ saved, error });
const unique = (list) => [...new Set(list)];
const without = (map, name) => Object.fromEntries(Object.entries(map ?? {}).filter(([n]) => n !== name));
const isBlank = (lineup) => lineup.every((id) => id == null);
const menKey = (lineup) => [...lineup].sort().join("|");
const listed = (names) => (names.length < 8 ? names.join(", ") : `${names.length} lineups`);

/** The place's lineup counts as looked at: this name's own lineup stands, and the place never writes over it. */
const placeSeen = (saved, name, places) => ({
  ...saved,
  spotSync:
    places[name]?.assigned_at != null
      ? { ...saved.spotSync, [name]: places[name].assigned_at }
      : without(saved.spotSync, name), // a place taken back is answered by the lineup the name has now
  pendingSync: without(saved.pendingSync, name),
});

/** Marks as looked at every place that holds other men, or the same men in other slots, than its name does. */
const keepOwn = (saved, names, places) =>
  names.reduce((s, name) => {
    const slots = places[name]?.slots;
    return Array.isArray(slots) && !sameLineup(slots, lineupOf(s.state, name)) ? placeSeen(s, name, places) : s;
  }, saved);

/**
 * Before anything else on every request: a name whose entries hold different started men becomes a name for each (labels.js splitNames), with
 * its padlocks. { saved (the one given when nothing splits), notes: [one sentence for each new name] }.
 */
export function splitApart(saved, { slate, nowMs, places }) {
  const r = splitNames(saved.state, { slate, nowMs });
  if (r.error || !r.splits.length) return { saved, notes: [] };
  const keptMen = { ...saved.keptMen },
    lateLocks = { ...saved.lateLocks };
  for (const { from, to } of r.splits)
    for (const map of [keptMen, lateLocks]) if (map[from]?.length) map[to] = [...map[from]];
  const next = keepOwn(
    { ...saved, state: r.state, keptMen, lateLocks },
    r.splits.map((s) => s.to),
    places,
  );
  return {
    saved: settleLateLocks(next),
    notes: r.splits.map((s) => `${s.to} was split from ${s.from}. ${s.reason}`),
  };
}

/** Why each name must wait for "It went through": { why: Map name -> sentence, error } (draft.js heldNames). */
function waits(state, env) {
  const h = heldNames(state, env);
  return { why: new Map(h.held.map((x) => [x.name, x.why])), error: h.error };
}
const waitWhy = (state, names, env) => {
  const w = waits(state, env);
  return w.error ?? names.map((n) => w.why.get(n)).find(Boolean) ?? null;
};

/** His yes, given for the men it asks about: confirmOut with confirmMen naming each of them, so a stale click never says yes to another. */
const saidYes = (body, ids) =>
  body.confirmOut === true && Array.isArray(body.confirmMen) && ids.every((id) => body.confirmMen.includes(id));

/** What a lineup needs his yes for: { why, men: [{ dk_id, name }] }, or null when he has given it. */
function askFor(body, lineups, why, ctx) {
  const men = lineups.flatMap((l) => outAlert(l, ctx)?.men ?? []).map(({ dk_id, name }) => ({ dk_id, name }));
  return saidYes(
    body,
    men.map((m) => m.dk_id),
  )
    ? null
    : { why, men };
}

/**
 * His DraftKings file, first or fresh: { saved, opened, error }. Every entry that holds a lineup and has no name gets one (labels.js
 * nameLineups); blank entries stay without a name until he names them. The route syncs the places after this, not before.
 */
export function openFile(saved, { text, fileName }, { slate, nowMs, places }) {
  const read = uploadText(saved, text, slate, fileName, new Date(nowMs).toISOString());
  if (read.error) return no(saved, read.error);
  const r = nameLineups(read.saved.state, { places });
  if (r.error) return no(saved, r.error);
  const names = r.named.map((g) => g.name);
  return {
    saved: keepOwn({ ...read.saved, state: r.state }, names, places),
    error: null,
    opened: {
      entries: r.state.entries.length,
      named: r.named,
      noLineup: r.noLineup,
      unread: r.unread,
      unreadFees: r.unreadFees,
      clashes: r.clashes,
      added: read.report?.added.map((a) => a.entryId) ?? [],
      gone: read.report?.gone ?? [],
      skipped: r.state.file.skipped,
      oddIds: r.state.file.oddIds,
    },
  };
}

/** A name as he types it: "gpp1", "GPP#1" and "GPP #1" are one name, and so are "cash" and "Cash". null when it cannot be a name. */
export function readName(raw) {
  const name = cleanSpotName(raw);
  if (name == null) return null;
  const m = /^gpp\s*#?\s*(\d{1,4})([a-z]*)$/i.exec(name);
  if (m) return `GPP #${Number(m[1])}${m[2].toLowerCase()}`;
  const cash = /^cash(?:\s*#?\s*(\d{1,4}))?$/i.exec(name);
  return cash ? (cash[1] ? `Cash #${Number(cash[1])}` : "Cash") : name;
}

/** The name he means: one that exists exactly as typed is that one, however it is spelled ("GPP1" beside "GPP #1"); a new one is readName's. */
function nameFor(raw, state, placeRows) {
  const typed = cleanSpotName(raw);
  return typed !== null && (spotNames(state).includes(typed) || Object.hasOwn(placeRows, typed))
    ? typed
    : readName(raw);
}

/**
 * Which name each entry has: body { pairs: [[entryId, name | null]], mapFp, drop? }. No lineup moves: an entry takes the lineup its name has.
 * A new name whose entries hold a lineup in the file has that one; a new name of blank entries is empty, and takes its saved place's lineup if
 * it has one. drop: an undo names what the change made, so the empty names go too. named: { count, prior (pairs that undo it), made }.
 */
export function nameEntries(saved, body, { places, placeRows }) {
  const s = saved.state,
    { pairs, drop = [] } = body;
  if (body.mapFp !== mapFp(s))
    return no(
      saved,
      "The names changed since this page drew them, so nothing was named. Look them over and try again.",
    );
  if (
    !Array.isArray(pairs) ||
    !pairs.length ||
    !pairs.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "string") ||
    !Array.isArray(drop)
  )
    return no(saved, "Choose the entries and the name they get.");
  const wanted = pairs.map(([id, raw]) => [id, raw === null ? null : nameFor(raw, s, placeRows)]);
  const bad = pairs.find(([, raw], k) => raw !== null && wanted[k][1] === null);
  if (bad) return no(saved, `${JSON.stringify(bad[1] ?? null)} cannot be a name, so nothing was named.`);
  if (new Set(wanted.map(([id]) => id)).size !== wanted.length)
    return no(saved, "An entry was given two names at once, so nothing was named.");
  if (wanted.some(([id]) => !Object.hasOwn(s.entrySpots, id)))
    return no(saved, "One of those entries is not in your DraftKings file, so nothing was named.");
  const prior = wanted.map(([id]) => [id, s.entrySpots[id] ?? null]);
  let state = s;
  for (const name of unique(wanted.map(([, n]) => n))) {
    const r = moveEntries(state, { entryIds: wanted.filter(([, n]) => n === name).map(([id]) => id), spot: name });
    if (r.error) return no(saved, r.error);
    state = r.state;
  }
  state = settleRows(state);
  // A name left with no entries stays while it holds a lineup: naming never loses one.
  const emptied = unique(prior.map(([, n]) => n)).filter((n) => n != null && isBlank(lineupOf(state, n)));
  state = dropRows(state, [...emptied, ...drop]);
  const made = Object.keys(state.spots).filter((n) => !Object.hasOwn(s.spots, n)),
    dropped = Object.keys(s.spots).filter((n) => !Object.hasOwn(state.spots, n));
  let next = { ...saved, state };
  for (const name of [...dropped, ...made])
    next = {
      ...next,
      spotSync: without(next.spotSync, name),
      pendingSync: without(next.pendingSync, name),
    };
  for (const name of made) if (!isBlank(lineupOf(state, name))) next = placeSeen(next, name, places);
  return {
    saved: settleLateLocks(next),
    error: null,
    named: { count: wanted.filter(([, n], k) => n !== prior[k][1]).length, prior, made },
  };
}

/** Why this saved lineup can go in no name on this slate now, or null. A man gone from the slate is asked about, not refused (canGoIn). */
const unusable = (l) =>
  l.legal === false ? ((l.reasons ?? []).find((x) => !/^No longer on this slate/.test(x)) ?? null) : null;

/** One saved lineup in one name, once every check has passed: { saved, notes } or { error }. A name with no entries lives in the places alone. */
function land(saved, name, l, { slate, nowMs }) {
  if (!spotNames(saved.state).includes(name)) return { saved, notes: [], moves: [] };
  const r = assignLineup(saved.state, { spot: name, lineup: l.slots, confirmOut: true, slate, nowMs }),
    [o] = r.outcomes;
  if (r.error || o.status === "flagged") return { error: r.error ?? o.reason };
  const landed = landLateLocks(
    { ...saved, state: r.state },
    name,
    l.late ?? null,
    contextFor(r.state, slate, nowMs).ctx,
  );
  return { saved: settleLateLocks(landed.saved), notes: landed.notes, moves: o.moves ?? [] };
}

/**
 * One saved lineup into one name: body { name, lineupId, confirmOut?, confirmMen? }. { saved, error, ask, placeWrites, notes, put: { name,
 * lineupId, entryIds, moves } }. ask: a man in it left the slate and has not started, so it goes in only on his yes; nothing changed.
 */
export function putLineup(saved, body, env) {
  const { slate, nowMs, lineups } = env,
    name = nameFor(body.name, saved.state, env.placeRows);
  if (name == null) return no(saved, "Say which name the lineup goes in.");
  const l = lineups.find((x) => String(x.id) === String(body.lineupId));
  if (!l) return no(saved, "That saved lineup is not here any more.");
  const why = unusable(l) ?? waitWhy(saved.state, [name], env);
  if (why) return no(saved, why);
  const can = canGoIn(saved.state, { name, lineup: l.slots, slate, nowMs });
  if (!can.ok && !can.ask) return no(saved, `This lineup cannot go in ${name}: ${can.why}`);
  if (can.ask) {
    const ask = askFor(body, [l.slots], can.why, contextFor(saved.state, slate, nowMs).ctx);
    if (ask) return { saved, error: null, ask };
  }
  const r = land(saved, name, l, env);
  if (r.error) return no(saved, r.error);
  return {
    saved: r.saved,
    error: null,
    notes: r.notes,
    placeWrites: [{ name, lineupId: String(l.id) }],
    put: {
      name,
      lineupId: String(l.id),
      entryIds: spotEntries(r.saved.state, name).map((e) => e.entryId),
      moves: r.moves,
    },
  };
}

/** Two names' lineups trade places, or neither moves: body { a, b, confirmOut?, confirmMen? }. No entry changes its name. */
export function swapNames(saved, body, env) {
  const { slate, nowMs, places } = env,
    { a, b } = body;
  const why = waitWhy(saved.state, [a, b], env);
  if (why) return no(saved, why);
  const run = (confirmOut) => swapLineups(saved.state, { a, b, confirmOut, slate, nowMs });
  let r = run(false);
  if (r.ask) {
    const { ctx } = contextFor(saved.state, slate, nowMs);
    const ask = askFor(
      body,
      [a, b].map((n) => lineupOf(saved.state, n)),
      r.why,
      ctx,
    );
    if (ask) return { saved, error: null, ask };
    r = run(true);
  }
  if (!r.ok) return no(saved, r.why);
  let next = { ...saved, state: r.state };
  for (const name of [a, b]) {
    next = placeSeen(next, name, places);
    const stay = (next.keptMen?.[name] ?? []).filter((id) => lineupOf(r.state, name).includes(id));
    next = {
      ...next,
      keptMen: stay.length ? { ...next.keptMen, [name]: stay } : without(next.keptMen, name),
    };
  }
  return { saved: settleLateLocks(next), error: null, swapped: { a, b } };
}

/**
 * Saved GPP lineups into the GPP names in number order: body { lineupIds? (his order; all saved GPP lineups without it), replace? }. Without
 * replace only empty names are filled, with lineups no name holds. { filled: { put: [{ name, lineupId }], refused: [{ name, lineupId, why }],
 * skipped: [{ lineupId, why }], noPlace: [lineupId], already: [lineupId] } }: every lineup asked for is in one of them. With no GPP entry
 * yet the places themselves are filled, and made as needed.
 */
export function fillInOrder(saved, body, env) {
  const { slate, nowMs, lineups, placeRows } = env,
    { lineupIds = null, replace = false } = body,
    s = saved.state;
  if (lineupIds !== null && !Array.isArray(lineupIds)) return no(saved, "Choose the lineups to put in.");
  const byId = new Map(lineups.map((l) => [String(l.id), l]));
  const asked =
    lineupIds === null ? lineups.filter((l) => l.mode === "GPP") : lineupIds.map((id) => byId.get(String(id)));
  if (asked.includes(undefined))
    return no(saved, "One of those saved lineups is not here any more, so none was put in.");
  const chosen = unique(asked);
  if (!chosen.length) return no(saved, "There are no saved GPP lineups to put in.");
  const skipped = chosen
    .map((l) => ({ lineupId: String(l.id), why: l.mode === "Cash" ? "It is a Cash lineup." : unusable(l) }))
    .filter((x) => x.why);
  const usable = chosen.filter((l) => !skipped.some((x) => x.lineupId === String(l.id)));

  const played = spotNames(s).filter((n) => spotEntries(s, n).length),
    inFile = played.some((n) => gppNumber(n) !== null);
  const savedAs = new Map(lineups.map((l) => [menKey(l.slots ?? []), String(l.id)]));
  const spots = inFile
    ? Object.fromEntries(
        played.map((n) => {
          const lineup = lineupOf(s, n);
          return [n, { lineup_id: isBlank(lineup) ? null : (savedAs.get(menKey(lineup)) ?? "file") }];
        }),
      )
    : placeRows;
  const plan = planInOrder({
    lineups: usable.map((l) => ({ id: l.id, swapped: false, mode: l.mode })),
    spots,
    replace: replace === true,
  });
  const extra = inFile ? plan.assignments.filter((a) => plan.created.includes(a.spot)) : [], // a name no entry has would play in no contest
    todo = plan.assignments.filter((a) => !extra.includes(a));
  const noPlace = [...extra.map((a) => a.lineupId), ...plan.left],
    placed = new Set([...todo.map((a) => a.lineupId), ...noPlace]),
    already = usable.map((l) => String(l.id)).filter((id) => !placed.has(id));

  const w = waits(s, env);
  if (w.error) return no(saved, w.error);
  let next = saved;
  const put = [],
    refused = [],
    notes = [];
  for (const { spot: name, lineupId } of todo) {
    const l = byId.get(lineupId),
      can = canGoIn(next.state, { name, lineup: l.slots, slate, nowMs }),
      r = w.why.has(name) || !can.ok ? { error: w.why.get(name) ?? can.why } : land(next, name, l, env);
    if (r.error) {
      refused.push({ name, lineupId, why: r.error });
      continue;
    }
    next = r.saved;
    notes.push(...r.notes);
    put.push({ name, lineupId });
  }
  const filled = { put, refused, skipped, noPlace, already };
  if (put.length) return { saved: next, error: null, notes, placeWrites: put, filled };
  const why =
    refused[0]?.why ??
    skipped[0]?.why ??
    (already.length && !noPlace.length ? "Those lineups are all in already." : "Every GPP name has a lineup already.");
  return { ...no(saved, `No lineup was put in. ${why}`), filled };
}

/**
 * Every saved lineup against one name, for "any lineup he built": { savedFor: { name, lineups: [{ id, label, tag, mode, lineup, ok, ask, why,
 * proj, salary, own, holds: [names with these eight men] }], men } }. Nothing is saved. Asked for one name at a time: it is not in the payload.
 */
export function savedFor(saved, body, env) {
  const { slate, nowMs, lineups } = env,
    s = saved.state,
    name = nameFor(body.name, s, env.placeRows);
  if (name == null) return no(saved, "Say which name to look at.");
  const { ctx, error } = contextFor(s, slate, nowMs);
  if (error) return no(saved, error);
  const wait = waitWhy(s, [name], env),
    mode = spotModeOf(s, name),
    men = {};
  const holders = new Map();
  for (const n of spotNames(s)) {
    const key = menKey(lineupOf(s, n));
    holders.set(key, [...(holders.get(key) ?? []), n]);
  }
  const rows = lineups.map((l) => {
    const slots = Array.isArray(l.slots) ? l.slots : [];
    for (const id of slots) men[id] ??= manView(ctx, id, [], mode);
    const why = wait ?? unusable(l),
      can = why ? { ok: false, why, ask: false } : canGoIn(s, { name, lineup: slots, slate, nowMs });
    return {
      id: String(l.id),
      label: l.label ?? null,
      tag: l.tag ?? null,
      mode: l.mode,
      lineup: slots,
      ...can,
      ...totalsOf(slots, ctx, mode),
      holds: holders.get(menKey(slots)) ?? [],
    };
  });
  return { saved, error: null, savedFor: { name, lineups: rows, men } };
}

/** The whole player pool for one name's own screen, with its mode's figures: { pool: { name, mode, fixed: [men who stay in their slots],
 *  men: [{ ...manView, status, frozen (why he can no longer be locked in or left out, or null) }] } }. */
export function pool(saved, body, { slate, nowMs }) {
  const s = saved.state,
    { name } = body;
  if (!spotNames(s).includes(name)) return no(saved, `There is no lineup called ${name ?? "that"}.`);
  const { ctx, error } = contextFor(s, slate, nowMs);
  if (error) return no(saved, error);
  const mode = spotModeOf(s, name);
  return {
    saved,
    error: null,
    pool: {
      name,
      mode,
      fixed: Object.keys(spotPins(s, name, ctx)),
      men: ctx.players.map((p) => ({
        ...manView(ctx, p.dk_id, [], mode),
        value: manFor(ctx, p.dk_id, mode)?.value ?? null,
        status: p.injury_status ?? null,
        frozen: frozenWhy(p.dk_id, ctx),
      })),
    },
  };
}

/**
 * The file as it would be made now: kind "changed" (only the entries that differ from what DraftKings has) or "all". Every row of a name that
 * must wait for "It went through" stays out, with why. { made (export.js's result), heldBack: [{ entryId, contestName, name, reasons }], unsure
 * (unsureNames of the entries in neither), error }.
 */
export function fileNow(state, kind, { slate, nowMs, hold = [] }) {
  const h = heldNames(state, { slate, nowMs });
  if (h.error) return { made: null, heldBack: [], unsure: null, error: h.error };
  const waiting = new Map(h.held.map((x) => [x.name, x.why]));
  const made = (kind === "all" ? exportAll : exportChanged)(state, {
    slate,
    nowMs,
    hold,
    spots: spotNames(state).filter((n) => !waiting.has(n)),
  });
  if (!made.ok) return { made: null, heldBack: [], unsure: null, error: made.error };
  const late = state.entries
    .filter((e) => waiting.has(state.entrySpots[e.entryId]))
    .map((e) => ({
      entryId: e.entryId,
      contestName: e.contestName,
      name: state.entrySpots[e.entryId],
      reasons: [waiting.get(state.entrySpots[e.entryId])],
    }));
  const other = made.heldBack.map(({ entryId, contestName, spot, reasons }) => ({
    entryId,
    contestName,
    name: spot,
    reasons,
  }));
  const heldBack = [...late, ...other],
    told = new Set([...made.changed, ...made.unchanged, ...heldBack.map((x) => x.entryId)]);
  return { made, heldBack, unsure: unsureNames(state, told), error: null };
}

/**
 * The names whose lineup is what DraftKings had, so nothing of theirs is a change, while a file downloaded since has another one that
 * DraftKings may hold by now: { names, why (one or two sentences) }, or null when there is none. told: the entries already in the file or held.
 */
function unsureNames(state, told) {
  const waiting = new Map(waitingRows(state).map((e) => [e.entryId, e.uploaded])),
    last = [],
    earlier = [];
  for (const { entryId } of state.entries) {
    const name = state.entrySpots[entryId];
    if (name == null || told.has(entryId)) continue;
    const lineup = lineupOf(state, name),
      row = waiting.get(entryId);
    if (isBlank(lineup)) continue;
    if (row && !sameLineup(row, lineup)) last.push(name);
    else if (unsureRowsOf(state, entryId).some((r) => !sameLineup(r, lineup))) earlier.push(name);
  }
  if (!last.length && !earlier.length) return null;
  const why = [
    last.length
      ? `The last file you downloaded has a different lineup for ${listed(unique(last))}. If you uploaded it, press It went through, then Download.`
      : null,
    earlier.length
      ? `An earlier file you downloaded has a different lineup for ${listed(unique(earlier))}. Drop in a fresh DraftKings file to see which one DraftKings has.`
      : null,
  ];
  return { names: unique([...last, ...earlier]), why: why.filter(Boolean).join(" ") };
}

/**
 * Download: one file, kept as the one waiting for "It went through". { saved, file: { kind, text, fileName, written, names, changed, unchanged,
 * heldBack, leftOut, notInThisFile, warning }, error }. notInThisFile: entries of the file it replaces that this one does not write again.
 */
export function download(saved, kind, env) {
  const { nowMs } = env,
    s = saved.state,
    f = fileNow(s, kind, env);
  if (f.error) return no(saved, f.error);
  const { made, heldBack, unsure } = f;
  if (!made.text) {
    const held = heldBack.length ? `No entry could go in a file. ${heldBack[0].reasons[0]}` : null,
      why = [held, unsure?.why].filter(Boolean).join(" ");
    return { ...no(saved, why || "Nothing changed, so there is no file to download."), heldBack };
  }
  const noted = noteExport(s, made, nowMs),
    fileName = uploadFileName(s, made, nowMs),
    written = [...made.changed, ...made.unchanged];
  const gone = unique(noted.notInThisFile.map((id) => s.entrySpots[id]).filter((n) => n != null));
  return {
    saved: {
      ...saved,
      state: { ...noted.state, pendingUpload: { ...noted.state.pendingUpload, fileName } },
      exportedAt: new Date(nowMs).toISOString(),
    },
    error: null,
    file: {
      kind,
      text: made.text,
      fileName,
      written: made.written,
      names: unique(written.map((id) => s.entrySpots[id])),
      changed: made.changed,
      unchanged: made.unchanged,
      heldBack,
      leftOut: made.leftOut.map((x) => ({ entryId: x.entryId, contestName: x.contestName, name: x.spot ?? null })),
      notInThisFile: noted.notInThisFile,
      warning: gone.length
        ? `${listed(gone)} ${gone.length === 1 ? "was" : "were"} in the last file you downloaded and ${gone.length === 1 ? "is" : "are"} not in this one. If you uploaded that file, drop in a fresh DraftKings file.`
        : null,
    },
  };
}

/** "It went through": the newest downloaded file is what DraftKings holds. { saved, went: { entries, skipped }, error }. exportedAt goes, so
 *  no later step waits on that file (screen-ops.js lateExport). */
export function wentThrough(saved) {
  const r = confirmUpload(saved.state);
  if (r.error) return no(saved, r.error);
  return {
    saved: { ...saved, state: r.state, exportedAt: null },
    error: null,
    went: { entries: r.confirmed.length, skipped: r.skipped },
  };
}

/** The old screens' operations this page uses too, by the name field each one takes. */
export const SHARED_OPS = [
  "swap",
  "undoSpot",
  "undoAll",
  "syncConfirm",
  "keepTakenBack",
  "keepMen",
  "excludeGames",
  "allow",
  "confirmMan",
  "dismissNotes",
];
const MOVES_MEN = ["swap", "undoSpot", "undoAll", "syncConfirm"];

/** One of SHARED_OPS through screen-ops.js applyOp: { saved, error, ask, notes, outcomes: [{ name, status, why, moves }] }. The old screens'
 *  refusal after any export gives way to this page's own rule: only a name a started man puts in doubt waits. */
export function sharedOp(saved, body, env) {
  if (MOVES_MEN.includes(body.op)) {
    const why = waitWhy(saved.state, body.op === "undoAll" ? spotNames(saved.state) : [body.spot], env);
    if (why) return no(saved, why);
  }
  const out = applyOp(
    saved,
    { ...body, afterExport: saved.exportedAt },
    { slate: env.slate, nowMs: env.nowMs, lineups: env.lineups, spotsFile: env.places },
  );
  if (out.error) return no(saved, out.error);
  const outcomes = (out.outcomes ?? []).map((o) => ({
    name: o.spot,
    status: o.status,
    why: o.reason ?? null,
    moves: o.moves ?? [],
  }));
  const asks = out.confirms ?? [];
  if (asks.length) {
    const men = asks.flatMap((c) => [
      ...(c.alert?.men ?? []).map(({ dk_id, name }) => ({ dk_id, name })),
      ...(c.back ?? []).map((id) => ({ dk_id: id, name: manName(saved.state, id, env) })),
    ]);
    const back = asks.some((c) => c.back?.length);
    const why = [
      ...asks.map((c) => c.alert?.text).filter(Boolean),
      ...(back ? ["This lineup holds a man you took out of it earlier."] : []),
    ].join(" ");
    return { saved, error: null, ask: { why, men }, outcomes };
  }
  const [only] = outcomes;
  if (outcomes.length === 1 && only.status === "flagged") return no(saved, only.why);
  return { saved: out.saved, error: null, notes: out.notes ?? [], outcomes };
}
const manName = (state, id, { slate, nowMs }) => {
  const { ctx } = contextFor(state, slate, nowMs);
  return ctx ? nameOf(id, ctx, state.entries) : id;
};
