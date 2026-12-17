// A learned team profile and a depth chart as plain JSON for the page (server/minutes/predictor-inputs.js writes them, minutes-plan.js reads them back), so the board and the Console work from the same
// numbers. Pure.

/** The predictor's chart (server/minutes/predictor-chart.js) as plain JSON, and back. Pure. */
export const chartToJson = (c) => (c ? { his: [...c.his], backup: [...c.backup] } : null);
export const chartFromJson = (j) => (j ? { his: new Set(j.his ?? []), backup: new Map(j.backup) } : null);

/** A team profile (minutes-predictor.js teamProfile): its Maps and Set as lists; the learner's summary is left out (the server keeps it). Pure. */
export function profileToJson(p) {
  return {
    games: p.games,
    starterCurve: p.starterCurve,
    benchCurve: p.benchCurve,
    depth: p.depth,
    order: p.order,
    usual: [...p.usual],
    adjust: p.adjust ? [...p.adjust] : null,
    ...(p.curve ? { curve: p.curve } : {}), // every man's minutes slot by slot, for the deep bench
    ...(p.roleBias ? { roleBias: p.roleBias } : {}), // the league's learned role table, only when learned (predictor-role.js)
    ...(p.past?.size ? { past: [...p.past] } : {}), // last season's minutes for tonight's men (R25)
    ...(p.last ? { last: p.last } : {}), // the team's last game: who played and whom the coach sat healthy (R42)
  };
}

/** The profile back from profileToJson's form, as projectTeam reads it. Pure. */
export function profileFromJson(j) {
  return {
    games: j.games,
    starterCurve: j.starterCurve,
    benchCurve: j.benchCurve,
    depth: j.depth,
    order: j.order,
    byId: new Map(j.order.map((m) => [m.id, m])),
    usual: new Set(j.usual),
    adjust: j.adjust ? new Map(j.adjust) : null,
    ...(j.curve ? { curve: j.curve } : {}),
    ...(j.roleBias ? { roleBias: j.roleBias } : {}),
    ...(Array.isArray(j.past) ? { past: new Map(j.past) } : {}),
    ...(j.last ? { last: j.last } : {}),
  };
}
