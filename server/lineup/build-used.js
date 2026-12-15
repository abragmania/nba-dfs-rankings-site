// What a build read and when (landmines 3, 4 and 6, Adam 12-15): the times and the figures its answer carries, kept with the build so a later
// look says what has changed (board/build-stamps.js), and the sentence naming a saved lock or exclude on a man no longer on the slate.
import { readOverrides } from "../slate/overrides.js";
import { modeWorking } from "../slate/store.js";
import { readNoKind, kindOf, LATE } from "./no-list.js";

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * { times, figures }. times: each saved file's own saved time (ISO, null when there is none or the build did not read it), `figures` the moment
 * our minutes and projections were read for this build. Min % and Max % live in the browser and are sent with the build, so their time is the
 * build's; a server copy of the settings gives its saved_at here. figures: { dk_id: [projection, salary] } of every man the search was handed.
 */
export function usedBy({ slate, slateData, mode, players, picks, lateSwap = false, plain = false, hand = false, limits = false, nowMs }) {
  const now = new Date(nowMs).toISOString();
  return {
    times: {
      built: now,
      pull: slateData.as_of?.pull_started ?? null,
      figures: now,
      overrides: readOverrides(slate).updated_at ?? null,
      picks: plain ? null : picks.saved_at ?? null,
      no: plain ? null : readNoKind(slate, slateData, kindOf(lateSwap ? LATE : mode)).saved_at,
      working: hand ? modeWorking(slate, slateData, mode).saved_at : null,
      limits: limits ? now : null,
    },
    figures: Object.fromEntries(players.filter((p) => typeof p.dk_id === "string" && p.dk_id).map((p) => [p.dk_id, [num(p.projection), num(p.salary)]])),
  };
}

/** "Not used, no longer on this slate: your lock on Walker Kessler, your exclude on Jo Smith.", or null. picks: store.js modePicks; late: a Late
 *  Optimize run, which takes no board lock. A man saved before names were kept is his DraftKings id. Pure. */
export function droppedPicksNote(picks, { late = false } = {}) {
  const name = (id) => picks.names?.[id] ?? `DraftKings id ${id}`;
  const gone = [
    ...(late ? [] : picks.dropped_locked ?? []).map((id) => `your lock on ${name(id)}`),
    ...(picks.dropped_excluded ?? []).map((id) => `your exclude on ${name(id)}`),
  ];
  return gone.length ? `Not used, no longer on this slate: ${gone.join(", ")}.` : null;
}
