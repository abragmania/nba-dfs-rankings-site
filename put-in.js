// A man put back In (the lead's ruling (c), 12-02, on Adam's 9:29 AM 12-02 order: minutes by role, no auto-reversion): our feeds have him Out and Adam put him back In, so he plays. With under
// PUT_IN_MIN_GAMES games this season his own games cannot place him, so he takes last season's mean in his usual role there (LAST_ROLE_MIN_GAMES or more games in it, joined by his
// Basketball-Reference id: personal-view.js lastRoleMean); with neither, the team's lowest rotation spot figure, never 0, named in the team's notes. Adam's chart drag or role mark still wins (tiers.js
// manFinish asks this only without them). Pure; runs in the browser too (the console page), so nothing is imported. Tests: tests/role_rules_1202.test.mjs.

export const PUT_IN_MIN_GAMES = 5; // under this many games this season, last season's role mean stands in (the lead's ruling (c))
export const LAST_ROLE_MIN_GAMES = 10; // last season's games in his usual role the mean needs (the lead's ruling (c))
export const ROTATION_BENCH = 5; // a working value: the rotation's bench spots (a ten-man rotation); the lowest of them above 0 is the stand-in with no last season
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

/** Whether the put-back-In figure applies: put back In, under PUT_IN_MIN_GAMES games this season, not in tonight's five, no role mark and no chart drag of Adam's on him. x: tiers.js's man. */
export const putInApplies = (x) => x.m.put_in === true && x.rows.length < PUT_IN_MIN_GAMES && x.tier !== "starter" && !x.marked && x.m.chart_moved !== true && x.m.depth_moved !== true; // depth_moved: his drag on our depth chart tonight (code review 12-02)

/**
 * The lead's 12-02 afternoon round (11-09 CLE, Nae'Qwan Tomlin: put back In, his place's figure 0): a plain bench man Adam put back In plays, so a figure of 0 for his place becomes the team's lowest
 * rotation spot figure above 0, said; his mark or drag still wins, and with no rotation spot on file the figure stands. fig: tiers.js's figure shape. Pure.
 */
export function putInNeverZero(x, fig, spots) {
  if (!fig || x.m.put_in !== true || x.tier !== "bench" || x.marked || x.m.chart_moved === true || x.m.depth_moved === true || !(isNum(fig.value) && fig.value <= 0)) return fig;
  const figs = (spots?.figs ?? []).slice(0, ROTATION_BENCH).filter((v) => isNum(v) && v > 0), low = figs.length ? Math.min(...figs) : null;
  if (low === null) return fig;
  return { ...fig, value: low, label: { ...fig.label, put_in_floor: r1(low) }, words: `${fig.words}; put back In over our feeds' Out, so he plays: the team's lowest rotation spot's ${r1(low)}, never 0 (the lead's ruling (c), 12-02)` };
}

/**
 * The review of 12-02: the bar a plain bench man Adam put back In never ends below, in the plan, the blend and the board's check: the lower of his place's figure and the team's lowest rotation spot
 * above 0, and above 0 always (his place's figure 0: that spot). null when it does not apply (not put back, not plain bench, his mark or drag, no figure and no spot). Pure.
 */
export function putInBar(x, value, spots) {
  if (x.m.put_in !== true || x.tier !== "bench" || x.marked || x.m.chart_moved === true || x.m.depth_moved === true) return null;
  const figs = (spots?.figs ?? []).slice(0, ROTATION_BENCH).filter((v) => isNum(v) && v > 0), low = figs.length ? Math.min(...figs) : null;
  if (isNum(value) && value > 0) return low === null ? value : Math.min(value, low);
  return low;
}

/**
 * His figure: { value, cap, source, basis, n, label, words } (tiers.js's figure shape), or null when neither last season's role mean nor a rotation spot is on file (the plan's other paths stand).
 * last: m.last_role ({ role: "starter" | "bench", mean, n } or null); spots: the team's bench-spot figures (team-fill.js benchSpots) or null; cap: MINUTES_CAP.
 */
export function putInFigure(x, spots, cap) {
  const L = x.m.last_role, few = `put back In with ${x.rows.length} game${x.rows.length === 1 ? "" : "s"} this season (under ${PUT_IN_MIN_GAMES})`;
  if (L && isNum(L.mean) && L.n >= LAST_ROLE_MIN_GAMES) return { value: L.mean, cap, source: "role", basis: x.tier, n: L.n, label: { kind: "put_in", role: L.role, value: r1(L.mean), n: L.n },
    words: `${x.tier === "bench_plus" ? "Bench+" : "Bench"}: ${few}, so last season's mean ${L.role === "starter" ? "as a starter" : "off the bench"}, his usual role, ${r1(L.mean)} over ${L.n} games` };
  const figs = (spots?.figs ?? []).slice(0, ROTATION_BENCH).filter((v) => isNum(v) && v > 0), low = figs.length ? Math.min(...figs) : null;
  if (low === null) return null;
  return { value: low, cap, source: "spot", basis: "bench_spot", n: spots.games, label: { kind: "put_in", value: r1(low), spot: (spots.figs ?? []).indexOf(low) + 1 },
    words: `Bench: ${few} and no last season in his usual role (${LAST_ROLE_MIN_GAMES}+ games) on file, so the team's lowest rotation spot figure ${r1(low)} (never 0)` };
}
