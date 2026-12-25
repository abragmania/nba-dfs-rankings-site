// The temporary what-if layer (Adam 2:03-2:15 PM 12-07): a list of men sitting, laid over the board while it is on, never saved. Pure ES module, no clock, no disk. Each screen that has one (the Cash
// ranks' Out, the Constellation tab's If he sits) holds its own list in the page's memory (whatif-page.js; gone on a reload, never written to scenarios.json, overrides.json, whatifs.json or any
// committed or published file) and no other tab sees it (Adam 1:59 PM 12-16); the server re-works the same list for what that screen asks of it (server/slate/whatif-temp.js), and the public site
// runs both in the visitor's browser. The If start changes of 12-07 went with their button on 12-16: nothing else made one.
// The numbers are the Console's own engine, never a second minutes hand-out: each changed team is whatif-model.js runWhatIf on the team as the board holds it (boardTeam), its sitters added to the
// Outs. The board's row then moves by the engine's change for that man (what-if minus as-is), so his own typed projection, bumps and the rest of the board stand. A change the engine cannot work
// (a team not on the Console, a game started) is named, never dropped (G62).
// The mirror, the Constellation tab's If he plays (Adam 2:55 PM 12-17): { kind: "in", id } takes a man Out on the board off the Outs in the same run. The board has him at 0, so he takes the engine's
// own figures whole; a figure the engine does not have stays missing and is said.
import { boardTeam, runWhatIf, emptyEdits } from "./whatif-model.js?v=ddf849cd8311";
import { teamStarted } from "./console-tipped.js?v=ddf849cd8311";
import { guessProjection } from "./instant-overrides.js?v=ddf849cd8311";
import { withFloor } from "./floor.js?v=ddf849cd8311";
import { isNum, isPlain, valuePer1k, round2 } from "./figures.js?v=ddf849cd8311";

/** How many changes one layer may hold. A working limit, not ruled on by Adam. */
export const MAX_LAYER = 12;
const ROLE_WORD = { starter: "starter", bench_plus: "B+", bench: "bench" };

/** The list with a change of `kind` on `id`, or without him when he has a change of either kind, so no man ever has both. */
const toggleKind = (kind) => (changes, id) =>
  changes.some((c) => c.id === id) ? changes.filter((c) => c.id !== id) : [...changes, { kind, id }];
/** The list with `id` sitting, or without him when he already has a change. Pure. */
export const toggleOut = toggleKind("out");
/** The list with `id`, Out on the board, playing, or without him when he already has a change. Pure. */
export const toggleIn = toggleKind("in");

/** Each change in words, as the Constellation tab and a build's note name it: "Maxey out", "Maxey in". nameOf(id) -> his short name. Pure. */
export const changeWords = (changes, nameOf) => changes.map((c) => `${nameOf(c.id)} ${c.kind}`);

/** The layer as a request carries it, checked at the boundary: { ok: true, changes } or { ok: false, why }. Each change names one man on the slate, no man twice. players: the slate's rows. Pure. */
export function checkLayer(list, players) {
  if (!Array.isArray(list)) return { ok: false, why: "the what-if layer must be a list" };
  if (list.length > MAX_LAYER) return { ok: false, why: `the what-if layer holds at most ${MAX_LAYER} changes` };
  const byId = new Map((players ?? []).map((p) => [String(p.dk_id), p])),
    seen = new Set(),
    out = [];
  for (const c of list) {
    if (!isPlain(c) || !["out", "in"].includes(c.kind) || Object.keys(c).some((k) => !["kind", "id"].includes(k)))
      return { ok: false, why: "each what-if change is { kind: out or in, id }" };
    if (typeof c.id !== "string" || !byId.has(c.id))
      return { ok: false, why: "a what-if change names a man who is not on this slate" };
    if (seen.has(c.id)) return { ok: false, why: "a man is in two what-if changes" };
    seen.add(c.id);
    out.push({ kind: c.kind, id: c.id });
  }
  return { ok: true, changes: out };
}

/** The men sitting and the men playing, by team: { team: { outs: [ids], ins: [ids] } }. teamOf(id) -> his team. Pure. */
export function teamPlans(changes, teamOf) {
  const plans = {};
  for (const c of changes) {
    const t = teamOf(c.id);
    if (t) (plans[t] ??= { outs: [], ins: [] })[c.kind === "in" ? "ins" : "outs"].push(c.id);
  }
  return plans;
}

/** What is said of the men asked to play (`ins`): one the engine could not bring back, or one it has no projection for. res: runWhatIf's answer on the team T; after: its rows by id. Pure. */
function inProblems(T, ins, res, after) {
  const said = [];
  for (const id of ins) {
    const name = T.byId[id]?.name ?? id,
      r = after.get(id);
    if (!T.byId[id]) said.push(`${name} has no row on the Console, so his what-if is not worked`);
    else if (!res.back.includes(id)) said.push(`${name} is not Out on the Console, so his what-if changes nothing`);
    else if (!isNum(r.proj))
      said.push(
        `${name} has no ${isNum(r.rate) ? "minutes" : "DK/min"} from our engine, so he has no projection and is not listed`,
      );
  }
  return said;
}

/**
 * The engine's word on each man of a changed team: { men: Map id -> { min0, min1, proj0, proj1, rate1, role1, sitting, back (Out on the board, playing in the what-if) }, problems: [why a change was not
 * worked] }. inputs, scen: the Console's inputs and his saved work (GET /console); teamOf(id); nowMs: the clock a started game is judged on. Pure.
 */
export function layerOverlay(inputs, scen, changes, { teamOf, nowMs }) {
  const men = new Map(),
    problems = [];
  for (const [team, { outs, ins }] of Object.entries(teamPlans(changes, teamOf))) {
    if (teamStarted(inputs, team, nowMs)) {
      problems.push(`${team}'s game has started, so its what-if is not worked`);
      continue;
    }
    const bt = boardTeam(inputs, scen, team);
    if (!bt) {
      problems.push(`${team} is not on the Console's inputs, so its what-if is not worked`);
      continue;
    }
    const res = runWhatIf(bt, outs, { edits: emptyEdits(), ins });
    const a = new Map(res.r0.rows.map((r) => [r.id, r]));
    for (const b of res.r1.rows) {
      const r0 = a.get(b.id),
        back = res.back.includes(b.id);
      if (!r0 || (r0.out && !back)) continue; // Out on the board already: the what-if changes nothing for him
      men.set(b.id, {
        min0: r0.min,
        min1: b.min,
        proj0: r0.proj,
        proj1: b.proj,
        rate1: b.rate,
        role1: b.out ? null : (ROLE_WORD[b.role] ?? null),
        sitting: res.sitters.includes(b.id),
        back,
      });
    }
    for (const id of res.already) problems.push(`${bt.T.byId[id]?.name ?? id} is Out on the board already`);
    problems.push(...inProblems(bt.T, ins, res, new Map(res.r1.rows.map((r) => [r.id, r]))));
  }
  return { men, problems };
}

const moved = (v, d) => (isNum(v) && isNum(d) ? Math.max(0, round2(v + d)) : v);
/** One mode's part of a row (mode-rows.js) moved by the same change: his typed projection stands. */
const modeMoved = (m, d, salary) =>
  !m || m.ovr?.projection != null || !isNum(m.projection)
    ? m
    : { ...m, projection: moved(m.projection, d), value: round2(valuePer1k(moved(m.projection, d), salary) ?? 0) };

/**
 * The projection and value of a man brought back, the board's own way for a man who plays (overrides.js mergeOverrides): his typed number, set aside while he is Out, counts again, else the engine's;
 * his thumb on top. A 0 typed on a man Out is no number for the night he plays. Missing stays missing. Pure.
 */
function playingFigures(proj, ovr, salary) {
  const typed = isNum(ovr?.projection) && ovr.projection !== 0 ? ovr.projection : null,
    projection = guessProjection(typed ?? (isNum(proj) ? round2(proj) : null), ovr?.steps),
    value = valuePer1k(projection, salary);
  return { projection, value: value === null ? null : round2(value) };
}

/** The row of a man Out on the board who plays in the what-if: the engine's minutes, DK/min and projection. Pure. */
function backRow(p, e) {
  const figures = playingFigures(e.proj1, p.ovr, p.salary),
    minutes = isNum(e.min1) ? round2(e.min1) : null;
  const modes = p.modes
    ? Object.fromEntries(
        Object.entries(p.modes).map(([k, m]) => [k, m ? { ...m, ...playingFigures(e.proj1, m.ovr, p.salary) } : m]),
      )
    : null;
  return {
    ...p,
    his: p.his === "out" ? null : p.his,
    ours: {
      ...(p.ours ?? {}),
      playing: true,
      minutes,
      rate: e.rate1,
      projection: isNum(e.proj1) ? round2(e.proj1) : null,
      marks: { ...(p.ours?.marks ?? {}), status: { text: "What-if: you have him playing on this screen (not real)" } },
    },
    minutes,
    ...figures,
    ...(modes ? { modes } : {}),
    ...(e.role1 ? { role_tonight: e.role1 } : {}),
    whatif: { in: true, dmin: minutes ?? 0, dproj: figures.projection ?? 0 },
  };
}

/** One board row under the layer, or the row as it is when the engine did not touch him. Pure. */
export function layeredRow(p, e) {
  if (!e) return p;
  if (e.back) return backRow(p, e);
  if (e.sitting) {
    const ours = {
      ...(p.ours ?? {}),
      playing: false,
      marks: { ...(p.ours?.marks ?? {}), status: { text: "What-if: you sat him on this screen (not real)" } },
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
export const applyOverlay = (players, overlay) =>
  players.map((p) => {
    const e = overlay.men.get(String(p.dk_id));
    return e ? withFloor(layeredRow(p, e)) : p; // his floor moves with the minutes, the projection and the role the what-if gives him
  });
