// A learned team profile and a depth chart as plain JSON for the page (server/minutes/predictor-inputs.js writes them, minutes-plan.js reads them back), so the board and the Console work from the same
// numbers. Pure.
import { crowdedNights } from "./team-trim.js?v=71fdfb0c12c8";

/** The predictor's chart (server/minutes/predictor-chart.js) as plain JSON, and back. Pure. */
export const chartToJson = (c) => (c ? { his: [...c.his], backup: [...c.backup] } : null);
export const chartFromJson = (j) => (j ? { his: new Set(j.his ?? []), backup: new Map(j.backup) } : null);

/** A team profile (minutes-predictor.js teamProfile): its Maps and Set as lists; the learner's summary is left out (the server keeps it). ids: tonight's men, whose games together are all it carries of them; null: everyone's. Pure. */
export function profileToJson(p, ids = null) {
  const on = ids ? new Set(ids) : null,
    // the team's crowded nights are read off every man who played them, those gone since included, before the games together are cut to tonight's men (team-trim.js)
    crowd = p.crowd ?? (p.together ? crowdedNights(p.together) : null);
  return {
    ...(crowd ? { crowd: { games: crowd.games, record: [...crowd.record].filter(([id]) => !on || on.has(id)) } } : {}),
    games: p.games,
    starterCurve: p.starterCurve,
    benchCurve: p.benchCurve,
    depth: p.depth,
    order: p.order,
    usual: [...p.usual],
    adjust: p.adjust ? [...p.adjust] : null,
    ...(p.starts ? { starts: p.starts } : {}), // this team's starts by man, for how far a fill-in starter goes
    ...(p.last ? { last: p.last } : {}), // the team's last game: who played and whom the coach sat healthy (R42)
    ...(p.together
      ? { together: Object.fromEntries(Object.entries(p.together).filter(([id]) => !on || on.has(id))) }
      : {}), // what each man played in the team's close games, for how two of them share minutes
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
    ...(j.starts ? { starts: j.starts } : {}),
    ...(j.last ? { last: j.last } : {}),
    ...(j.together ? { together: j.together } : {}),
    ...(j.crowd ? { crowd: { games: j.crowd.games, record: new Map(j.crowd.record) } } : {}),
  };
}
