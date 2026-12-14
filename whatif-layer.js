// The temporary what-if layer (Adam 2:03-2:15 PM 12-07, the cash ranks' If out and If start): a list of changes laid over the board while it is on, never saved. Pure ES module, no clock, no
// disk: the page holds the list in its own memory (whatif-bar.js; gone on a reload, never written to scenarios.json, overrides.json, whatifs.json or any committed or published file), the
// server's build route re-works it from the same list for a build made under it (server/slate/whatif-temp.js), and the public site runs both in the visitor's browser.
// The numbers are the Console's own engine, never a second minutes hand-out: each changed team is whatif-model.js runWhatIf on the team as the board holds it (boardTeam), its sitters added to the
// Outs and an If start as the Console's Starter mark with its one-click pick of whom he replaces (role-marks.js trimToFive pickOf). The board's row then moves by the engine's change for that man
// (what-if minus as-is), so his own typed projection, bumps and the rest of the board stand. A change the engine cannot work (a team not on the Console, a game started) is named, never dropped (G62).
import { boardTeam, runWhatIf, emptyEdits } from "./whatif-model.js";
import { teamStarted } from "./console-tipped.js";
import { isNum, isPlain, valuePer1k, round2 } from "./figures.js";

/** How many changes one layer may hold. A working limit, not ruled on by Adam. */
export const MAX_LAYER = 12;
const KINDS = ["out", "start"];
const ROLE_WORD = { starter: "starter", bench_plus: "B+", bench: "bench" };

const about = (c, id) => c.id === id || c.for === id;
/** The list with an If out on `id` turned on or off; any other change about him goes. Pure. */
export function toggleOut(changes, id) {
  const on = changes.some((c) => c.kind === "out" && c.id === id);
  return on
    ? changes.filter((c) => !(c.kind === "out" && c.id === id))
    : [...changes.filter((c) => !about(c, id)), { kind: "out", id }];
}
/** The list with "id starts for forId" turned on or off; other changes about either man go. Pure. */
export function setStart(changes, id, forId) {
  const on = changes.some((c) => c.kind === "start" && c.id === id && c.for === forId);
  return on
    ? changes.filter((c) => !(c.kind === "start" && c.id === id))
    : [...changes.filter((c) => !about(c, id) && !about(c, forId)), { kind: "start", id, for: forId }];
}
/** The list without change i. Pure. */
export const dropChange = (changes, i) => changes.filter((_, j) => j !== i);

/** Each change in words, as the banner names it: "Maxey out", "Oubre starts for George". nameOf(id) -> his short name. Pure. */
export const changeWords = (changes, nameOf) =>
  changes.map((c) => (c.kind === "out" ? `${nameOf(c.id)} out` : `${nameOf(c.id)} starts for ${nameOf(c.for)}`));

/**
 * The layer as a request carries it, checked at the boundary (the build route): { ok: true, changes } or { ok: false, why }. Each change names men on the slate; a start names two men of one team;
 * no man is in two changes. players: the slate's rows. Pure.
 */
export function checkLayer(list, players) {
  if (!Array.isArray(list)) return { ok: false, why: "the what-if layer must be a list" };
  if (list.length > MAX_LAYER) return { ok: false, why: `the what-if layer holds at most ${MAX_LAYER} changes` };
  const byId = new Map((players ?? []).map((p) => [String(p.dk_id), p])),
    seen = new Set(),
    out = [];
  for (const c of list) {
    if (!isPlain(c) || !KINDS.includes(c.kind) || Object.keys(c).some((k) => !["kind", "id", "for"].includes(k)))
      return { ok: false, why: "each what-if change is { kind: out | start, id, for? }" };
    const ids = c.kind === "out" ? [c.id] : [c.id, c.for];
    if (!ids.every((id) => typeof id === "string" && byId.has(id)))
      return { ok: false, why: "a what-if change names a man who is not on this slate" };
    if (c.kind === "start" && (c.id === c.for || byId.get(c.id).team !== byId.get(c.for).team))
      return { ok: false, why: "an If start names two different men of one team" };
    if (ids.some((id) => seen.has(id))) return { ok: false, why: "a man is in two what-if changes" };
    ids.forEach((id) => seen.add(id));
    out.push(c.kind === "out" ? { kind: "out", id: c.id } : { kind: "start", id: c.id, for: c.for });
  }
  return { ok: true, changes: out };
}

/** The changes by team: { team: { outs: [ids], starts: [ids], picks: { id: forId } } }. teamOf(id) -> his team. Pure. */
export function teamPlans(changes, teamOf) {
  const plans = {};
  for (const c of changes) {
    const t = teamOf(c.id);
    if (!t) continue;
    const p = (plans[t] ??= { outs: [], starts: [], picks: {} });
    if (c.kind === "out") p.outs.push(c.id);
    else {
      p.starts.push(c.id);
      p.picks[c.id] = c.for;
    }
  }
  return plans;
}

/**
 * The engine's word on each man of a changed team: { men: Map id -> { min0, min1, proj0, proj1, role1, sitting }, problems: [why a change was not worked] }. inputs, scen: the Console's inputs and his
 * saved work (GET /console); teamOf(id); nowMs: the clock a started game is judged on. Pure.
 */
export function layerOverlay(inputs, scen, changes, { teamOf, nowMs }) {
  const men = new Map(),
    problems = [];
  for (const [team, plan] of Object.entries(teamPlans(changes, teamOf))) {
    if (teamStarted(inputs, team, nowMs)) {
      problems.push(`${team}'s game has started, so its what-if is not worked`);
      continue;
    }
    const bt = boardTeam(inputs, scen, team);
    if (!bt) {
      problems.push(`${team} is not on the Console's inputs, so its what-if is not worked`);
      continue;
    }
    const res = runWhatIf(bt, plan.outs, { edits: emptyEdits(), starts: plan.starts, picks: plan.picks });
    const a = new Map(res.r0.rows.map((r) => [r.id, r]));
    for (const b of res.r1.rows) {
      const r0 = a.get(b.id);
      if (!r0 || r0.out) continue; // Out on the board already: the what-if changes nothing for him
      men.set(b.id, {
        min0: r0.min,
        min1: b.min,
        proj0: r0.proj,
        proj1: b.proj,
        role1: b.out ? null : (ROLE_WORD[b.role] ?? null),
        sitting: res.sitters.includes(b.id),
      });
    }
    for (const id of res.already) problems.push(`${bt.T.byId[id]?.name ?? id} is Out on the board already`);
  }
  return { men, problems };
}

const moved = (v, d) => (isNum(v) && isNum(d) ? Math.max(0, round2(v + d)) : v);
/** One mode's part of a row (mode-rows.js) moved by the same change: his typed projection stands. */
const modeMoved = (m, d, salary) =>
  !m || m.ovr?.projection != null || !isNum(m.projection)
    ? m
    : { ...m, projection: moved(m.projection, d), value: round2(valuePer1k(moved(m.projection, d), salary) ?? 0) };

/** One board row under the layer, or the row as it is when the engine did not touch him. Pure. */
export function layeredRow(p, e) {
  if (!e) return p;
  if (e.sitting) {
    const ours = {
      ...(p.ours ?? {}),
      playing: false,
      marks: { ...(p.ours?.marks ?? {}), status: { text: "What-if: you sat him in the cash ranks (not real)" } },
    };
    return {
      ...p,
      his: p.his === "in" ? null : p.his,
      ours,
      minutes: 0,
      projection: 0,
      value: 0,
      whatif: { out: true },
    };
  }
  const dmin = isNum(e.min1) && isNum(e.min0) ? e.min1 - e.min0 : 0,
    dproj = isNum(e.proj1) && isNum(e.proj0) ? e.proj1 - e.proj0 : 0,
    typed = p.ovr?.projection != null;
  const projection = typed ? p.projection : moved(p.projection, dproj);
  const modes = p.modes
    ? Object.fromEntries(Object.entries(p.modes).map(([k, m]) => [k, modeMoved(m, dproj, p.salary)]))
    : p.modes;
  return {
    ...p,
    minutes: moved(p.minutes, dmin),
    projection,
    value: projection === p.projection ? p.value : round2(valuePer1k(projection, p.salary) ?? 0),
    ...(modes ? { modes } : {}),
    ...(e.role1 ? { role_tonight: e.role1 } : {}),
    whatif: { dmin: round2(dmin), dproj: typed ? 0 : round2(dproj) },
  };
}

/** The board's rows with the overlay laid on. Pure. */
export const applyOverlay = (players, overlay) => players.map((p) => layeredRow(p, overlay.men.get(String(p.dk_id))));
