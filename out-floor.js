// No healthy teammate loses minutes when a man goes Out (Adam's ruling, 6:21 PM 12-01 through the lead: "the Out man's minutes first lift anyone who would fall below, then the normal split takes the
// rest"; he ruled out leaving a team short of 240). Each engine (server/minutes/engine.js outFloorFor, server/board/console-tier.js tierScenario) plans the team once more with each recent Out man put
// back (a man Out tonight with a game in the team's last RECENT_GAMES games; one Out all season changes nothing), its five set by one rule both run (refFive), and holds every man still playing at or
// above the highest figure those plans gave him in his role now (floorsFrom, floorsNow, liftToFloors), so the two agree.
// Pure; runs in the browser too (the console page), so nothing is imported. Tests: tests/out_floor.test.mjs.

const EPS = 1e-9;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

/** The recent Out men: ids Out tonight whose own games (rows: [{ min, date }]) include one on or after `since` (the team's RECENT_GAMES-th last game) with minutes. rowsOf(id) -> rows. Pure. */
export function recentOuts(ids, rowsOf, since) {
  if (!since) return [];
  return ids.filter((id) => (rowsOf(id) ?? []).some((g) => g.date >= since && g.min > 0));
}

/** The plans with a recent Out man put back, summed up: Map id -> { tier: the highest figure any of them gave him in that role }. Plain data, so the server sends it to the Console. plans: [Map id -> { auto, tier }]. Pure. */
export function floorsFrom(plans) {
  const out = new Map();
  for (const p of plans) for (const [id, e] of p) if (isNum(e?.auto) && e.tier) { const t = out.get(id) ?? {}; t[e.tier] = Math.max(t[e.tier] ?? -Infinity, e.auto); out.set(id, t); }
  return out;
}

/** Each man's floor in the role he has now (a man who would start with the Out man back but comes off the bench now is not held at a starter's figure): Map id -> floor. byTier: floorsFrom's (a Map, or its entries); now: the plan's Map id -> { tier }. Pure. */
export function floorsNow(byTier, now) {
  const out = new Map();
  for (const [id, t] of byTier instanceof Map ? byTier : new Map(byTier ?? [])) { const tier = now?.get(id)?.tier, v = tier ? t?.[tier] : undefined; if (isNum(v)) out.set(id, v); }
  return out;
}

/**
 * The five of the put-back plan, one rule on both engines (they must plan the same state): tonight's five as it is; when the Out man is a starter on the standing chart (out.starter), he takes back the
 * place of the man moved into the five who is not a standing starter, the one at his position first (info(id).pos), else the one lowest on the standing chart (info(id).rank); with none, he sits.
 * First, though: the lineup pages' five when it names him, all its other men play and Adam's role marks agree with it (pages: its ids, applied tonight or not; playing: tonight's playing ids; marks: id ->
 * role, his marks and the news's calls as the engine reads them). With a mark against it (a man of it marked off, a man outside it marked Starter), the rule above runs on tonight's five, which his marks
 * already set (code review 12-01, finding 6: the pages' five passes through his marks). five: tonight's starters' ids; out: { id, starter, pos }; info(id) -> { top5, pos, rank }. Returns the ids. Pure.
 */
export function refFive(five, out, info, pages = null, playing = null, marks = null) {
  const ids = five.map(String), pg = (pages ?? []).map(String), mk = marks ?? {};
  const OFF = new Set(["bench", "bench_plus", "oor"]), agrees = pg.every((id) => !OFF.has(mk[id])) && Object.entries(mk).every(([id, r]) => r !== "starter" || pg.includes(String(id)) || !(playing ?? ids).map(String).includes(String(id)));
  // the lineup pages' five, when it names him and every man of it plays in the put-back state: the five the pages would have set (it is not applied tonight only because he is Out)
  if (pg.length === 5 && agrees && pg.includes(String(out?.id)) && pg.every((id) => id === String(out.id) || (playing ?? ids).map(String).includes(id))) return pg;
  if (!out?.starter || OFF.has(mk[String(out.id)])) return ids;
  const moved = ids.filter((id) => !info(id)?.top5 && mk[id] !== "starter"); // a man he marked Starter keeps his place (finding 6: his marks hold in the put-back plan too)
  if (!moved.length) return ids;
  const at = moved.filter((id) => out.pos && info(id)?.pos === out.pos), pool = at.length ? at : moved;
  // the one lowest on the standing chart leaves; a man with no place on it counts as lowest (code review 12-01, finding 6)
  const rk = (id) => (isNum(info(id)?.rank) ? info(id).rank : Infinity), gone = [...pool].sort((a, b) => (rk(a) === rk(b) ? String(a).localeCompare(String(b)) : rk(b) > rk(a) ? 1 : -1))[0];
  return [...ids.filter((id) => id !== gone), String(out.id)];
}

/** The team's note on a lift (G62), one wording for both engines: outNames: the recent Out men; res: liftToFloors's; nameOf(id). Pure. */
export function outFloorNote(outNames, res, nameOf) {
  const list = outNames.length < 2 ? outNames.join("") : `${outNames.slice(0, -1).join(", ")} and ${outNames.at(-1)}`;
  return `No healthy teammate ends below his figure with ${list} playing: ${res.lifted.map((l) => `${nameOf(l.id)} lifted to ${r1(l.to)}`).join(", ")}, taken from the men above their own figures${res.short > 0.05 ? `; ${r1(res.short)} could not be found, the others at their own figures` : ""}`;
}

/**
 * Lifts each man below his floor to it, taking what that costs from the bench men above theirs, in proportion to how far above they are, never below their floor or Adam's own floors (e.floor: a
 * Bench+ man's average); no starter gives and no man with no floor of his own gives (the lead's 7:22 PM ruling); the team's total is unchanged. A man held as our engine has him (e.blend_used only "engine" with a restriction or a limit) neither lifts nor gives. byId: the
 * plan's Map id -> entry ({ auto, floor, why, restriction, label }); floors: floorsFrom's. Returns { byId (a new Map; lifted and giving men get a why line), lifted: [{ id, from, to }], short: what
 * could not be lifted for want of room }. Pure.
 */
export function liftToFloors(byId, floors, outNames = []) {
  const held = (e) => Boolean(e.restriction) || isNum(e.label?.limit) || e.label?.kind === "override";
  const men = [...byId].filter(([, e]) => isNum(e.auto) && !held(e)), need = new Map(), room = new Map();
  for (const [id, e] of men) {
    const f = floors.get(id);
    if (isNum(f) && f > e.auto + 0.05) need.set(id, f - e.auto);
    // the lead's 7:22 PM ruling (Adam 11-18 taken literally): no starter gives to the lift, and a man with no put-back figure in his role now gives nothing either (nothing to say he would not fall below)
    else room.set(id, e.tier === "starter" || !isNum(f) ? 0 : Math.max(0, e.auto - Math.max(f, isNum(e.floor) ? e.floor : 0)));
  }
  const want = [...need.values()].reduce((s, v) => s + v, 0), have = [...room.values()].reduce((s, v) => s + v, 0);
  if (want <= EPS || have <= EPS) return { byId, lifted: [], short: want };
  const k = Math.min(1, have / want), give = want * k, out = new Map(byId), lifted = [], who = outNames.length ? ` (${outNames.join(", ")} Out)` : "";
  for (const [id, n] of need) { const e = byId.get(id), to = e.auto + n * k; out.set(id, { ...e, auto: to, why: `${e.why}; never below his figure with the recent Out men playing${who}, ${r1(floors.get(id))}: lifted ${r1(e.auto)} to ${r1(to)}` }); lifted.push({ id, from: e.auto, to }); }
  for (const [id, r] of room) { if (r <= EPS) continue; const e = byId.get(id), to = e.auto - (give * r) / have; out.set(id, { ...e, auto: to, why: `${e.why}; ${r1(e.auto - to)} of it to the men a teammate's Out would leave below their figure = ${r1(to)}` }); }
  return { byId: out, lifted, short: want - give };
}
