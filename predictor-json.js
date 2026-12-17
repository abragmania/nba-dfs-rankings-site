// A learned team profile and a depth chart as plain JSON for the page (server/minutes/predictor-inputs.js writes them, minutes-plan.js reads them back), so the board and the Console work from the same
// numbers. Pure.

/** The predictor's chart (server/minutes/predictor-chart.js) as plain JSON, and back. Pure. */
export const chartToJson = (c) => (c ? { his: [...c.his], backup: [...c.backup] } : null);
export const chartFromJson = (j) => (j ? { his: new Set(j.his ?? []), backup: new Map(j.backup) } : null);

const rowsOf = (m) => [...m].map(([a, row]) => [a, [...row]]),
  mapOf = (rows) => new Map(rows.map(([a, row]) => [a, new Map(row)]));

/** A team profile (minutes-predictor.js teamProfile): its Maps and Set as lists; the learner's summary is left out (the server keeps it). Pure. */
export function profileToJson(p) {
  return {
    games: p.games,
    starterCurve: p.starterCurve,
    benchCurve: p.benchCurve,
    depth: p.depth,
    order: p.order,
    usual: [...p.usual],
    absorb: [...p.absorb].map(([u, a]) => [u, a.m, [...a.gains]]),
    adjust: p.adjust ? [...p.adjust] : null,
    ...(p.curve ? { curve: p.curve } : {}), // every man's minutes slot by slot, for the deep bench
    ...(p.with ? { with: rowsOf(p.with) } : {}), // each man's minutes with and without each teammate (contextShift)
    ...(p.away ? { away: rowsOf(p.away) } : {}), // who was out in his recent games (seenOut)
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
    absorb: new Map(j.absorb.map(([u, m, g]) => [u, { m, gains: new Map(g) }])),
    adjust: j.adjust ? new Map(j.adjust) : null,
    ...(j.curve ? { curve: j.curve } : {}),
    ...(j.with ? { with: mapOf(j.with) } : {}),
    ...(j.away ? { away: mapOf(j.away) } : {}),
    ...(j.roleBias ? { roleBias: j.roleBias } : {}),
    ...(Array.isArray(j.past) ? { past: new Map(j.past) } : {}),
    ...(j.last ? { last: j.last } : {}),
  };
}
