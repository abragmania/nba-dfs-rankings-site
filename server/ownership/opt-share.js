// Optimal-lineup share, an input of our ownership model (Adam 1:47 PM 12-02: "I'd think % of optimizations they land in would have to be part of it"): on the field's view of the night
// (TwoGun's projections and DraftKings' salaries; the men our feeds have Out left out), the project's own optimizer (server/lineup/optimize.js, Cash: the exact best lineup under the
// DraftKings classic slots and the $50,000 cap) is run OPT_RUNS times, each man's projection varied by normal noise with a spread of OPT_SD of it, from a fixed seed so the same board gives
// the same shares; each man's share is the part of those lineups he is in. Pure (the clock is read only to report the time taken).
import { optimize } from "../lineup/optimize.js?v=f312f1483069";
import { seededRandom } from "../lineup/fast-search.js?v=f312f1483069";
import { hashOf } from "../../lineup-proposals.js?v=f312f1483069";

export const OPT_RUNS = 200; // the lead 12-02: 200 (16 to 60 ms a lineup on the 12-02 slates alone: about 3 to 12 seconds a board)
export const OPT_SD = 0.15;
export const OPT_SEED = 20261202;

/**
 * The key of a board's share: every man's id, TwoGun projection, salary, game and roster slots, in id order, with the runs, spread and seed. A new pull, a man turning Out or In, or
 * a changed figure gives a new key; the same board gives the same key in the app and on the public site. men as optimalShare takes them. Pure.
 */
export function shareKey(men, { runs = OPT_RUNS, sd = OPT_SD, seed = OPT_SEED } = {}) {
  const rows = [...men]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((m) => [String(m.id), m.proj, m.salary, m.game, (m.roster_positions ?? []).join("/")]);
  return `${runs}-${sd}-${seed}-${rows.length}-${hashOf(JSON.stringify(rows))}`;
}

/** A standard normal draw from a uniform source (Box-Muller). Pure. */
export function normalFrom(random) {
  const u = Math.max(random(), 1e-12),
    v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Each man's share of the optimal lineups. men: [{ id, name, team, game, salary, roster_positions, proj }], the men playing only. Returns { share: Map id -> 0..1, runs, lineups, ms }
 * or { problem } in words (the optimizer refused the night, or found no lineup on a run). The men are taken in id order, so the board's row order never changes a share.
 */
export function optimalShare(men, { runs = OPT_RUNS, sd = OPT_SD, seed = OPT_SEED, now = Date.now } = {}) {
  const t0 = now(),
    list = [...men].sort((a, b) => String(a.id).localeCompare(String(b.id))),
    rng = seededRandom(seed),
    hits = new Map(list.map((m) => [String(m.id), 0]));
  const base = list.map((m) => ({
    dk_id: String(m.id),
    name: m.name,
    team: m.team,
    game: m.game,
    salary: m.salary,
    roster_positions: m.roster_positions,
    projection: m.proj,
  }));
  let lineups = 0;
  for (let k = 0; k < runs; k++) {
    const players = base.map((p) => ({ ...p, projection: Math.max(0, p.projection * (1 + sd * normalFrom(rng))) }));
    const r = optimize({ players, mode: "Cash", settings: { count: 1 }, refMs: 0 });
    if (r.error) return { problem: `the optimizer refused the night (${r.error})` };
    const l = r.lineups[0];
    if (!l) return { problem: `the optimizer found no lineup on run ${k + 1}${r.note ? ` (${r.note})` : ""}` };
    for (const p of l.slots) hits.set(p.dk_id, hits.get(p.dk_id) + 1);
    lineups++;
  }
  return { share: new Map([...hits].map(([id, n]) => [id, n / lineups])), runs, lineups, ms: now() - t0 };
}
