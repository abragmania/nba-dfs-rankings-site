// What the Entries page draws, small enough for 150 names (the old screens' is screen-model.js). Pure: no fs, no clock. Nothing here decides:
// the engine says what is changed, held and fixed. Lineups are lists of 8 DraftKings ids in slot order (PG SG SF PF C G F UTIL), and `men` holds
// each man used anywhere in the answer once. The exact shape is in handoff/entries-page-job3-design-2026-12-30.md, "What job 3b built".
import { inMode } from "../../mode-rows.js?v=c5f6897b88ca";
import { marksNotesOf, spotModeOf } from "./board-excludes.js?v=c5f6897b88ca";
import { waitingEntries } from "./confirm-upload.js?v=c5f6897b88ca";
import { contextFor, entryBlocks, slotsDiffering, spotPins } from "./entry-state.js?v=c5f6897b88ca";
import { heldNames } from "./draft.js?v=c5f6897b88ca";
import { fileNow } from "./entries-ops.js?v=c5f6897b88ca";
import { uploadFileName } from "./export.js?v=c5f6897b88ca";
import { lineupOf, spotNames, unusableIn } from "./maps.js?v=c5f6897b88ca";
import { totalsOf } from "./reopt.js?v=c5f6897b88ca";
import { clockOf, fee, hashText, manView, mapFp, orderSpots, sourceOf } from "./screen-model.js?v=c5f6897b88ca";
import { isCashContest } from "./shell.js?v=c5f6897b88ca";

/** Why a place's saved lineup is not in its name yet, one sentence. p: one of syncSpots' pending. */
function placeWhy(p) {
  if (p.incomplete) return `The lineup saved for ${p.spot} does not have 8 players, so it was not used.`;
  if (p.takenBack)
    return `The lineup in ${p.spot} was taken back on the Lineups page. Keep it, or put back what DraftKings has.`;
  if (p.alert) return p.alert.text;
  if (p.back?.length)
    return `The lineup saved for ${p.spot} holds ${p.back.map((m) => m.name).join(", ")}, taken out of ${p.spot} earlier.`;
  return `A different lineup was saved for ${p.spot} on the Lineups page.`;
}

/** The men used, once each: add(id, mode) keeps his GPP row, and his Cash figures beside it when a Cash name uses him and they differ. */
function menUsed(ctx, entries) {
  const men = {};
  return {
    men,
    add(id, mode) {
      if (id == null) return;
      if (!men[id]) {
        const row = manView(ctx, id, entries, "GPP");
        men[id] = row.missing ? row : { ...row, status: ctx.man(id)?.injury_status ?? null };
      }
      if (mode !== "Cash" || men[id].cash || men[id].missing || !inMode(ctx.man(id), "Cash")) return;
      const { proj, floor, own } = manView(ctx, id, entries, "Cash");
      if (proj !== men[id].proj || floor !== men[id].floor || own !== men[id].own) men[id].cash = { proj, floor, own };
    },
  };
}

/** The draft with each version's totals worked out now, for the page. */
function draftView(draft, state, ctx, addAll) {
  if (!draft) return null;
  const { id, rev, startedAt, takeOut, rolls, note, notes } = draft;
  addAll(takeOut, "GPP");
  return {
    id,
    rev,
    startedAt,
    takeOut,
    rolls,
    note,
    notes,
    names: draft.names.map((n) => {
      const mode = spotModeOf(state, n.name);
      for (const ids of [n.locks, n.excludes, ...n.versions.map((v) => v.lineup)]) addAll(ids, mode);
      const { from: _from, ...rest } = n;
      return { ...rest, versions: n.versions.map((v) => ({ ...v, ...totalsOf(v.lineup, ctx, mode) })) };
    }),
  };
}

/**
 * entriesModel(saved, { slate, nowMs, places, placeRows, pending, run, pull, boardStamp }) -> { ok: true, ... } or { ok: false, error }. places
 * and placeRows as entries-ops.js env; pending: syncSpots' waiting places; run: the roll under way, as the route tells it.
 */
export function entriesModel(saved, args) {
  const { slate, nowMs, places, placeRows, pending = [], run = null, pull = null, boardStamp = null } = args,
    { state } = saved;
  const { ctx, error } = contextFor(state, slate, nowMs);
  if (error) return { ok: false, error };
  const { men, add } = menUsed(ctx, state.entries),
    addAll = (ids, mode) => ids.forEach((id) => add(id, mode));
  const hold = pending.filter((p) => p.takenBack).map((p) => p.spot);
  const file = fileNow(state, "changed", { slate, nowMs, hold }),
    changed = file.made?.changed ?? [];
  const waits = new Map(heldNames(state, { slate, nowMs }).held.map((h) => [h.name, h.why]));
  const members = new Map();
  for (const e of state.entries) {
    const name = state.entrySpots[e.entryId];
    if (name != null) members.set(name, [...(members.get(name) ?? []), e]);
  }
  const placeOf = (name) => (Object.hasOwn(places, name) ? places[name] : null);

  const names = orderSpots([...members.keys()]).map((name) => {
    const entries = members.get(name),
      lineup = lineupOf(state, name),
      row = Object.hasOwn(state.spots, name) ? state.spots[name] : null,
      dk = row?.atUpload ?? null,
      mode = spotModeOf(state, name),
      fees = entries.map(fee);
    addAll(lineup, mode);
    addAll(dk ?? [], mode);
    addAll(unusableIn(state, name), mode);
    addAll(saved.keptMen?.[name] ?? [], mode);
    return {
      name,
      mode,
      entryIds: entries.map((e) => e.entryId),
      fees: fees.every((f) => f != null) ? Math.round(fees.reduce((a, b) => a + b, 0) * 100) / 100 : null,
      lineup,
      ...totalsOf(lineup, ctx, mode),
      dk,
      dkWhy: row?.atUploadWhy ?? null,
      dkTotals: dk && slotsDiffering(dk, lineup).length ? totalsOf(dk, ctx, mode) : null,
      proven: row?.proven ?? null,
      source: sourceOf(state, name, placeOf(name)),
      fixed: Object.keys(spotPins(state, name, ctx)),
      locks: saved.keptMen?.[name] ?? [],
      takenOut: unusableIn(state, name),
      block: waits.get(name) ?? entries.flatMap((e) => entryBlocks(e, ctx))[0] ?? null,
    };
  });

  const contests = new Map();
  for (const e of state.entries) {
    const key = e.contestId || e.contestName;
    if (!contests.has(key))
      contests.set(key, {
        id: e.contestId,
        name: e.contestName,
        fee: fee(e),
        feeText: e.entryFee,
        cash: isCashContest(e.contestName),
        entries: [],
      });
    contests.get(key).entries.push({
      entryId: e.entryId,
      name: state.entrySpots[e.entryId] ?? null,
      blank: e.uploaded.every((id) => id == null),
      unread: e.readFlags[0] ?? null,
    });
  }

  // Names no entry has: a lineup can wait in one before any entry is named to it.
  const idle = orderSpots([
    ...new Set([...spotNames(state), ...Object.keys(placeRows)].filter((name) => !members.has(name))),
  ]).map((name) => {
    const known = spotNames(state).includes(name),
      place = placeOf(name),
      lineup = known ? lineupOf(state, name) : (place?.slots ?? null),
      mode = spotModeOf(state, name);
    addAll(lineup ?? [], mode);
    return {
      name,
      mode,
      lineup: lineup?.some((id) => id != null) ? lineup : null,
      lineupId: place?.lineup_id ?? null,
      ...(lineup ? totalsOf(lineup, ctx, mode) : { proj: null, salary: null, own: null }),
    };
  });

  const clock = clockOf(slate, nowMs),
    next = clock.games.find((g) => !g.started && g.tipMs != null);
  const waiting = state.pendingUpload,
    sent = waitingEntries(state);
  const model = {
    ok: true,
    slate: state.slate,
    nowMs,
    pull,
    boardStamp,
    games: clock.games,
    nextLock: next?.tipMs ?? null,
    file: {
      name: saved.uploadName,
      uploadedAt: saved.uploadedAt,
      entries: state.entries.length,
      skipped: state.file.skipped,
      oddIds: state.file.oddIds,
      tableChecked: ctx.fileTable != null,
      gone: state.gone,
    },
    waiting: waiting
      ? {
          fileName: waiting.fileName ?? null,
          madeAt: waiting.madeAt,
          entries: sent.length,
          names: orderSpots(new Set(sent.map((id) => state.entrySpots[id]).filter((n) => n != null))),
        }
      : null,
    changed: {
      names: orderSpots(new Set(changed.map((id) => state.entrySpots[id]))),
      entryIds: changed,
      heldBack: file.heldBack,
      unsure: file.unsure,
      fileName: file.made ? uploadFileName(state, file.made, nowMs) : null,
      error: file.error,
    },
    contests: [...contests.values()],
    names,
    places: idle,
    waitingPlaces: pending.map((p) => ({
      name: p.spot,
      lineupId: p.lineupId,
      takenBack: p.takenBack === true,
      incomplete: p.incomplete === true,
      confirmMen: [...(p.alert?.men ?? []), ...(p.back ?? [])].map((m) => m.dk_id),
      why: placeWhy(p),
    })),
    draft: draftView(saved.draft, state, ctx, addAll),
    run,
    excludedGames: saved.excludedGames ?? [],
    notes: saved.syncNotes ?? [],
    marksNotes: marksNotesOf(ctx),
    men,
  };
  return { ...model, fp: fingerprint(model, clock.tipped), mapFp: mapFp(state) };
}

/** What a download names, so a file is made only of what the page drew: the pull, the games tipped, every lineup, name and row going out. */
const fingerprint = (model, tipped) =>
  hashText(
    JSON.stringify([
      model.pull,
      model.boardStamp,
      tipped,
      model.names.map((n) => [n.name, n.lineup, n.entryIds]),
      model.changed.entryIds,
      model.changed.heldBack.map((h) => h.entryId),
      model.waiting?.madeAt ?? null,
    ]),
  );
