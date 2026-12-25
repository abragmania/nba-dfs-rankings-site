// Adam's edits on one team, pure (tests/minutes_engine.test.mjs): Out and back in, typed minutes and typed DK/min (tonight only), undo of one mark or of his last edit, and reset. The up and down moves (promote,
// demote) and their undo are retired (12-15): there is one depth chart, and a drag on it on the Console is the one move. Every answer is a new record; nothing is written here. A refused edit throws MINUTES_REFUSED with the reason in plain words.
import { isNum, round2 } from "../../figures.js?v=8fec606c0f15";
import { MinutesError, MIN_MAX, RATE_MAX, emptyTeamEdits } from "./store.js?v=8fec606c0f15";

export const RETIRED_MOVES = ["promote", "demote"];
export const ACTIONS = ["out", "in", "minutes", "rate", "undo", "undo_last", "reset"];
export const UNDO_KINDS = ["minutes", "rate", "status"];
const refuse = (msg) => {
  throw new MinutesError("MINUTES_REFUSED", msg);
};
const clone = (x) => structuredClone(x);

/** Checks a POST body at the boundary: { action, id?, value?, kind? }. Returns the checked body or throws MINUTES_BAD_BODY, or MINUTES_MOVE_RETIRED for an up or down move. ids: the team's board ids. */
export function checkBody(body, ids) {
  const bad = (msg) => {
    throw new MinutesError("MINUTES_BAD_BODY", msg);
  };
  if (!body || typeof body !== "object" || Array.isArray(body)) bad("Body must be a JSON object.");
  const extra = Object.keys(body).filter((k) => !["action", "id", "value", "kind"].includes(k));
  if (extra.length) bad(`Unknown field: ${extra[0].slice(0, 20)}.`);
  if (RETIRED_MOVES.includes(body.action))
    throw new MinutesError(
      "MINUTES_MOVE_RETIRED",
      "Moving a man up or down this list is retired, and nothing was saved: drag him on the Console's depth chart, or mark him Starter, Bench+ or Bench.",
    );
  if (!ACTIONS.includes(body.action)) bad(`"action" must be one of ${ACTIONS.join(", ")}.`);
  if (["undo_last", "reset"].includes(body.action)) return { action: body.action };
  if (typeof body.id !== "string" || !ids.has(body.id))
    bad('"id" must be the DraftKings id of a man on this team tonight.');
  if (body.action === "minutes" || body.action === "rate") {
    const max = body.action === "minutes" ? MIN_MAX : RATE_MAX;
    if (body.value !== null && !(isNum(body.value) && body.value >= 0 && body.value <= max))
      bad(`"value" must be a number from 0 to ${max}, or null to clear it.`);
    return { action: body.action, id: body.id, value: body.value === null ? null : round2(body.value) };
  }
  if (body.action === "undo") {
    if (!UNDO_KINDS.includes(body.kind)) bad(`"kind" must be one of ${UNDO_KINDS.join(", ")}.`);
    return { action: "undo", id: body.id, kind: body.kind };
  }
  return { action: body.action, id: body.id };
}

/**
 * One edit. state: { chart (the team's chart, for his name), rec (tonight's record for the team), keyOf: Map id -> chart key, newsOut: Set of ids the news has Out,
 * outIds: Set of ids not playing tonight (typed minutes or DK/min on one is refused), roleOf(id) (optional: his role in the plan now, logged with typed minutes) }.
 * Returns { rec } (the new record).
 */
export function applyEdit(state, edit, at) {
  const rec = clone(state.rec ?? emptyTeamEdits()),
    name = (id) => state.chart.men[state.keyOf.get(id)]?.name ?? id;
  const n = 1 + Math.max(0, ...rec.log.map((e) => e.n ?? 0)); // order of his edits when two share a time
  switch (edit.action) {
    case "out": {
      const wasIn = rec.in.includes(edit.id);
      if (!wasIn && (rec.out.includes(edit.id) || state.newsOut.has(edit.id)))
        refuse(`${name(edit.id)} is already Out tonight.`);
      rec.in = rec.in.filter((x) => x !== edit.id);
      if (!state.newsOut.has(edit.id)) rec.out.push(edit.id);
      rec.log.push({ at, n, kind: "out", id: edit.id, prev: wasIn });
      return { rec };
    }
    case "in": {
      const wasOut = rec.out.includes(edit.id);
      if (!wasOut && (rec.in.includes(edit.id) || !state.newsOut.has(edit.id)))
        refuse(`${name(edit.id)} is already playing tonight.`);
      rec.out = rec.out.filter((x) => x !== edit.id);
      if (state.newsOut.has(edit.id)) rec.in.push(edit.id);
      rec.log.push({ at, n, kind: "in", id: edit.id, prev: wasOut });
      return { rec };
    }
    case "minutes":
    case "rate": {
      const k = edit.action === "minutes" ? "min" : "rate",
        prev = rec[k][edit.id] ?? null;
      if (edit.value !== null && state.outIds?.has(edit.id))
        refuse(
          `${name(edit.id)} is Out tonight, so a typed ${edit.action === "minutes" ? "minutes" : "DK/min"} figure would not count; put him back in first.`,
        );
      if (prev === edit.value) refuse(`That is already his ${edit.action === "minutes" ? "minutes" : "DK/min"}.`);
      if (edit.value === null) delete rec[k][edit.id];
      else rec[k][edit.id] = edit.value;
      const role = k === "min" ? (state.roleOf?.(edit.id) ?? null) : null; // the role he held as he typed, kept in the log for the record
      rec.log.push({ at, n, kind: k, id: edit.id, prev, ...(role ? { role } : {}) });
      return { rec };
    }
    case "undo":
      return undoMark(rec, edit);
    case "undo_last":
      return undoLast(rec);
    case "reset":
      return { rec: emptyTeamEdits() };
    default:
      return refuse(`Unknown action ${edit.action}.`);
  }
}

/** Drops one of his marks on a man: his typed minutes or DK/min, or his Out / back-in (status). */
function undoMark(rec, edit) {
  const id = edit.id;
  const k = edit.kind === "minutes" ? "min" : edit.kind === "rate" ? "rate" : null;
  if (k) {
    if (!(id in rec[k]))
      refuse(`You have not typed his ${edit.kind === "minutes" ? "minutes" : "DK/min"}, so there is nothing to undo.`);
    delete rec[k][id];
    rec.log = rec.log.filter((e) => !(e.kind === k && e.id === id));
    return { rec };
  }
  if (!rec.out.includes(id) && !rec.in.includes(id))
    refuse("You have not marked him Out or back in, so there is nothing to undo.");
  rec.out = rec.out.filter((x) => x !== id);
  rec.in = rec.in.filter((x) => x !== id);
  rec.log = rec.log.filter((e) => !((e.kind === "out" || e.kind === "in") && e.id === id));
  return { rec };
}

/** Undoes his most recent edit on the team tonight. */
function undoLast(rec) {
  const entry = rec.log.pop() ?? null;
  if (!entry) refuse("There is no edit of yours on this team to undo.");
  if (entry.kind === "min" || entry.kind === "rate") {
    if (entry.prev === null) delete rec[entry.kind][entry.id];
    else rec[entry.kind][entry.id] = entry.prev;
  } else if (entry.kind === "out") {
    rec.out = rec.out.filter((x) => x !== entry.id);
    if (entry.prev) rec.in.push(entry.id);
  } else {
    rec.in = rec.in.filter((x) => x !== entry.id);
    if (entry.prev) rec.out.push(entry.id);
  }
  return { rec };
}
