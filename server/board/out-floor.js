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

/**
 * The Out men the floor puts back, in the order given: each recent Out man (recentOuts), and (the lead's ruling of 12-02, ATL 11-18 Jalen Wilson) each man Out by Adam's own call (the Minutes page or
 * the Console) whom the board had playing, recent game or not: his Out frees minutes the engine had given him, so no teammate may lose by it. ownCall(id): Out tonight by his call, not by our feeds. Pure.
 */
export function floorOutIds(ids, rowsOf, since, ownCall = () => false) {
  const recent = new Set(recentOuts(ids, rowsOf, since));
  return ids.filter((id) => recent.has(id) || ownCall(id));
}

/** Code review 12-02: at most OUT_FLOOR_MAX recent Out men are put back per team (each put-back plan runs the floor again for the others, so the work grows fast with them); both engines cap alike. */
export const OUT_FLOOR_MAX = 4;
/**
 * The recent Out men put back: { kept (ids, in the order given), dropped (ids) }: the OUT_FLOOR_MAX whose last game with minutes is newest (ties: the higher mean minutes, then id), the rest dropped and named by the caller (outFloorGapNotes).
 * rowsOf(id) -> his games [{ min, date }]. Pure.
 */
export function capOuts(ids, rowsOf, max = OUT_FLOOR_MAX, ownCall = () => false) {
  if (ids.length <= max) return { kept: [...ids], dropped: [] };
  const played = (id) => (rowsOf(id) ?? []).filter((g) => g.min > 0), last = (id) => played(id).reduce((a, g) => (String(g.date) > a ? String(g.date) : a), "");
  const mean = (id) => { const p = played(id); return p.length ? p.reduce((s, g) => s + g.min, 0) / p.length : 0; }; // a tie on the date (men of the same last game): the bigger role first (ATL 11-18, Jalen Wilson)
  // builder A2, 12-02 (11-14 CLE, Khalifa Diop Out by the Minutes page past four recent feed Outs: no floor from him, Bryant 36 to 29.9; Adam 12-02: no healthy teammate loses minutes when a man goes
  // Out): a man Out by Adam's own call (ownCall) is kept first, the others by their newest game
  const own = (id) => (ownCall(id) ? 1 : 0);
  const top = new Set([...ids].sort((a, b) => own(b) - own(a) || (last(a) !== last(b) ? (last(b) > last(a) ? 1 : -1) : mean(b) - mean(a) || String(a).localeCompare(String(b)))).slice(0, max).map(String));
  return { kept: ids.filter((id) => top.has(String(id))), dropped: ids.filter((id) => !top.has(String(id))) };
}
/** The team's notes for what the floor did not do (G62), one wording for both engines: dropped (names past the cap); failed ([{ name, why }]: a put-back plan that threw). [] with neither. Pure. */
export function outFloorGapNotes(dropped = [], failed = []) {
  return [...(dropped.length ? [`The Out floor puts back the ${OUT_FLOOR_MAX} recent Out men with the newest games only (code review 12-02), so no floor is set from ${dropped.join(", ")}`] : []),
    ...failed.map((f) => `The Out floor could not plan the team with ${f.name} put back (${f.why}), so no floor is set from him; the team keeps its minutes`)];
}

/** The plans with a recent Out man put back, summed up: Map id -> { tier: the highest figure any of them gave him in that role }. Plain data, so the server sends it to the Console. plans: [Map id -> { auto, tier }]. Pure. */
export function floorsFrom(plans) {
  const out = new Map();
  for (const p of plans) for (const [id, e] of p) if (isNum(e?.auto) && e.tier) { const t = out.get(id) ?? {}; t[e.tier] = Math.max(t[e.tier] ?? -Infinity, e.auto); out.set(id, t); }
  return out;
}

/** Each man's floor in the role he has now (a man who would start with the Out man back but comes off the bench now is not held at a starter's figure): Map id -> floor. byTier: floorsFrom's (a Map, or its entries); now: the plan's Map id -> { tier }. Pure. */
// The lead's ruling of 12-02 (nobody is worse off for any promotion): a man promoted by the Out (bench to Bench+ or the five) is held at the highest figure the plans gave him in his role now or any lower one
const TIER_RANK = { bench: 1, bench_plus: 2, starter: 3 };
export function floorsNow(byTier, now) {
  const out = new Map();
  for (const [id, t] of byTier instanceof Map ? byTier : new Map(byTier ?? [])) {
    const tier = now?.get(id)?.tier, r = TIER_RANK[tier];
    const vs = tier ? Object.entries(t ?? {}).filter(([k, v]) => isNum(v) && (k === tier || (r && TIER_RANK[k] && TIER_RANK[k] <= r))).map(([, v]) => v) : [];
    if (vs.length) out.set(id, Math.max(...vs));
  }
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
  // the lineup pages' five, when every man of it plays in the put-back state: the five the pages would have set (naming him, it is not applied tonight only because he is Out). The lead's ruling of
  // 12-02 (no healthy teammate ends below his shown figure from the run without that Out): a pages' five not naming him is the five our engine runs with him playing too, so he sits there, as he
  // would on the board and the Console (DET, Paul Reed Out: put back into the five, Kevin Huerter lost his floor as a starter and fell 26.8 to 25.7)
  if (pg.length === 5 && agrees && pg.every((id) => id === String(out?.id) || (playing ?? ids).map(String).includes(id))) return pg;
  // the lead's review of 12-02 (11-09 CHA, Grayson Allen Out; Adam's no-loss rule first): with tonight's five from TwoGun's flags (out.flagFive), a flagged Out man off the standing top five takes back
  // the place of the five's man with no flag, as the run with him playing sets it (tiers.js chooseFive)
  // builder A2, 12-02 (11-07 WAS, Trae Young Out: the flag five's Ayton left the put-back five for the fill man Carrington, so George's floor fell 34.3 to 33.8; 11-04 ATL, Jalen Johnson, a standing
  // starter with no flag, sat with him in): with tonight's five from the flags, the flags alone say who starts with him back, standing starter or not: a flagged man takes back the place of a man of the
  // five with no flag (six flags: the one lowest on the standing chart), a man with no flag sits
  // The review of 7f4ca52b (fault 1): a man Out by our feeds is never flagged (the slate keeps him only in its Out list: 11-25 Anunoby, Mobley), so the flags decide only for a man Out by Adam's own
  // call (out.feed_out !== true); a feed Out goes by the standing-starter rule (out.starter)
  const byFlag = out?.flagFive === true && out?.feed_out !== true;
  if ((byFlag ? out?.flag !== true : !out?.starter) || OFF.has(mk[String(out.id)])) return ids;
  if (byFlag && ids.length < 5) return [...ids, String(out.id)]; // a short five: he simply joins it
  let moved = ids.filter((id) => (byFlag ? info(id)?.flag !== true : !info(id)?.top5) && mk[id] !== "starter"); // a man he marked Starter keeps his place (finding 6: his marks hold in the put-back plan too)
  if (!moved.length && byFlag) moved = ids.filter((id) => mk[id] !== "starter");
  if (!moved.length) return ids;
  const at = moved.filter((id) => out.pos && info(id)?.pos === out.pos), pool = at.length ? at : moved;
  // the one lowest on the standing chart leaves; a man with no place on it counts as lowest (code review 12-01, finding 6)
  const rk = (id) => (isNum(info(id)?.rank) ? info(id).rank : Infinity), gone = [...pool].sort((a, b) => (rk(a) === rk(b) ? String(a).localeCompare(String(b)) : rk(b) > rk(a) ? 1 : -1))[0];
  return [...ids.filter((id) => id !== gone), String(out.id)];
}

/** The team's note on a lift (G62), one wording for both engines: outNames: the recent Out men; res: liftToFloors's; nameOf(id). Pure. */
export function outFloorNote(outNames0, res, nameOf) {
  const outNames = [...outNames0].sort((a, b) => String(a).localeCompare(String(b))); // one order on both engines (their Out lists come in different orders; the 12-02 afternoon round)
  const list = outNames.length < 2 ? outNames.join("") : `${outNames.slice(0, -1).join(", ")} and ${outNames.at(-1)}`;
  // code review 12-02: nobody could be lifted (no man above his own figure had room): who stayed short, said
  if (!res.lifted.length) return `The Out floor could not lift anyone with ${list} playing: no man above his own figure has room to give; staying short: ${(res.stuck ?? []).map((s) => `${nameOf(s.id)} ${r1(s.at)} (his figure ${r1(s.floor)})`).join(", ")}`;
  return `No healthy teammate ends below his figure with ${list} playing: ${res.lifted.map((l) => `${nameOf(l.id)} lifted to ${r1(l.to)}`).join(", ")}, taken from the men above their own figures${res.short > 0.05 ? `; ${r1(res.short)} could not be found, the others at their own figures` : ""}${res.spotGave?.length ? `; under their new bench spot's figure, giving to the lifted men (the lead's ruling of 12-02: Adam's rule first): ${res.spotGave.map((g) => `${nameOf(g.id)} ${r1(g.to)} (spot figure ${r1(g.spot)})`).join(", ")}` : ""}`;
}

/**
 * Lifts each man below his floor to it, taking what that costs from the bench men above theirs, in proportion to how far above they are, never below their floor or Adam's own floors (e.floor: a
 * Bench+ man's average); no starter gives and no man with no floor of his own gives (the lead's 7:22 PM ruling); the team's total is unchanged. A man held as our engine has him (e.blend_used only "engine" with a restriction or a limit) neither lifts nor gives. byId: the
 * plan's Map id -> entry ({ auto, floor, why, restriction, label }); floors: floorsFrom's. Returns { byId (a new Map; lifted and giving men get a why line), lifted: [{ id, from, to }], short: what
 * could not be lifted for want of room, spotGave: [{ id, to, spot }] the men moved up the bench who gave below their new spot's figure (the lead's ruling on Q1, 12-02) }. Pure.
 */
export function liftToFloors(byId, floors, outNames = []) {
  const held = (e) => Boolean(e.restriction) || isNum(e.label?.limit) || e.label?.kind === "override";
  const men = [...byId].filter(([, e]) => isNum(e.auto) && !held(e)), need = new Map(), room = new Map();
  for (const [id, e] of men) {
    const f = floors.get(id);
    if (isNum(f) && f > e.auto + 0.05) need.set(id, f - e.auto);
    // the lead's 7:22 PM ruling (Adam 11-18 taken literally): no starter gives to the lift, and a man with no put-back figure in his role now gives nothing either (nothing to say he would not fall below)
    // the lead's ruling on Q1, 12-02: Adam's rule wins, so a plain bench man moved up the bench gives down to his own figure without that Out (f), never below it, and not only to his new spot's figure
    // (his entry's floor and role_check, tiers.js and minutes-blend.js); each who ends under that spot figure is named (spotGave, outFloorNote) and marked on his role_check for the board's self-check
    else room.set(id, e.tier === "starter" || !isNum(f) ? 0 : Math.max(0, e.auto - Math.max(f, e.tier !== "bench" && isNum(e.floor) ? e.floor : 0)));
  }
  const want = [...need.values()].reduce((s, v) => s + v, 0), have = [...room.values()].reduce((s, v) => s + v, 0);
  // code review 12-02: men below their floor with nobody able to give are named (stuck; outFloorNote), never dropped silently
  if (want <= EPS || have <= EPS) return { byId, lifted: [], short: want, stuck: want > EPS ? [...need].map(([id, n]) => ({ id, at: byId.get(id).auto, floor: byId.get(id).auto + n })) : [] };
  const k = Math.min(1, have / want), give = want * k, out = new Map(byId), lifted = [], who = outNames.length ? ` (${[...outNames].sort((a, b) => String(a).localeCompare(String(b))).join(", ")} Out)` : "";
  for (const [id, n] of need) { const e = byId.get(id), to = e.auto + n * k; out.set(id, { ...e, auto: to, ...(e.role_check ? { role_check: { ...e.role_check, lifted: true } } : {}) /* the board's self-check reads it (R15, the lead's 12-02 round) */, why: `${e.why}; never below his figure with the recent Out men playing${who}, ${r1(floors.get(id))}: lifted ${r1(e.auto)} to ${r1(to)}` }); lifted.push({ id, from: e.auto, to }); }
  const spotGave = [];
  for (const [id, r] of room) {
    if (r <= EPS) continue;
    const e = byId.get(id), to = e.auto - (give * r) / have, spot = e.role_check?.floor, under = isNum(spot) && to < spot - 0.05;
    if (under) spotGave.push({ id, to, spot });
    out.set(id, { ...e, auto: to, ...(under ? { role_check: { ...e.role_check, gave: true } } : {}), why: `${e.why}; ${r1(e.auto - to)} of it to the men a teammate's Out would leave below their figure = ${r1(to)}${under ? `, under his new spot's ${r1(spot)} (Adam's rule first: no healthy teammate loses minutes when a man goes Out)` : ""}` });
  }
  return { byId: out, lifted, short: want - give, spotGave };
}
