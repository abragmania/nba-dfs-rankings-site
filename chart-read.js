// What is read off the one depth chart once his moves are on it: the chart read across, and the minutes predictor's starter backups and order. Pure, and apart from the engine's own modules, so the
// Console and the public site work the same from a chart moved in the browser (depth-lay.js) as the app's engine does from the saved one (server/minutes/depth-view.js, predictor-chart.js).
import { POSITIONS, claimPairs, reaches } from "./depth-cols.js?v=5b33ff6366c6";
import { nameKey } from "./name-key.js?v=5b33ff6366c6";

/** The chart read across, the Minutes page's order: every column's first man (PG to C), then every second man, and on, then the men with no position, then `rest` (keys) the chart does not hold. Pure. */
export function chartOrderOf(chart, rest = []) {
  const depth = Math.max(0, ...POSITIONS.map((p) => chart.cols[p].length)),
    across = [];
  for (let i = 0; i < depth; i++) for (const p of POSITIONS) if (chart.cols[p][i]) across.push(chart.cols[p][i]);
  return [...new Set([...across, ...chart.none, ...rest])];
}

/**
 * Each starter's backup on the one depth chart: the man right under him in his column before tonight's Outs (depth-view.js depthFor's base), as [starter's id, backup's id] pairs for the predictor's chart
 * (predictor-core.js chartFromJson's `backup`). depth: engine.js teamState's depth, or null; board: its men ([{ id (DraftKings), key }]); men: the predictor's own ([{ key (a DraftKings id, or "out:<name key>"), id }]).
 * A pair with a man the predictor does not hold is left out. Pure.
 */
export function chartBackups(depth, board, men) {
  if (!depth?.base) return [];
  const idOf = chartIds(depth, board, men);
  return Object.values(depth.base.cols)
    .map((c) => [idOf(c[0]), idOf(c[1])])
    .filter(([a, b]) => a && b);
}

/** (chart key) -> the man's id as the predictor holds him, or null. depth, board, men: chartBackups'. Pure. */
function chartIds(depth, board, men) {
  const dk = new Map((board ?? []).filter((b) => b.key).map((b) => [b.key, String(b.id)])),
    names = new Map((depth.men ?? []).map((m) => [m.key, m.name])),
    ids = new Map((men ?? []).map((m) => [m.key, m.id]));
  return (key) => ids.get(dk.get(key)) ?? ids.get(`out:${nameKey(names.get(key) ?? "")}`) ?? null;
}

/**
 * The one depth chart's order for the predictor, its men's ids read across (chartOrderOf: every column's first man, then every second man, and on): who joins a short rotation next
 * (rotation-tonight.js nextIn). { ids, cols ({ position: its column's ids, top down }), up: [[a man Adam dragged, a man under him in his column]], down: [[a man over him, the man dragged]] }: his own drags, which the order by minutes there never
 * turns over. lowered, only when there are any: the men he dragged DOWN their own column, now under a man he did not move whom the chart had under them; such a man still has `up` pairs over the men
 * left below him, so this tells him from one dragged up (rotation-tonight.js sitsSayNothing). depth, board, men: chartBackups'. null with no chart. Pure.
 */
export function chartOrder(depth, board, men) {
  if (!depth?.base) return null;
  const idOf = chartIds(depth, board, men),
    moved = depth.base.moved ?? new Set(),
    up = [],
    down = [];
  for (const col of Object.values(depth.base.cols))
    for (const [i, over] of col.entries())
      for (const under of col.slice(i + 1)) {
        const pair = [idOf(over), idOf(under)];
        if (!pair[0] || !pair[1]) continue;
        if (moved.has(over)) up.push(pair);
        if (moved.has(under)) down.push(pair);
      }
  const lowered = Object.entries(depth.base.cols).flatMap(([pos, col]) => {
    const was = depth.seed?.[pos] ?? [];
    return col.filter(
      (key, i) =>
        moved.has(key) &&
        was.includes(key) &&
        col.slice(0, i).some((over) => !moved.has(over) && was.indexOf(over) > was.indexOf(key)),
    );
  });
  // over, only when there are any: what his drags claim, [the man he put on top, the man under him], for the minutes the two compete for (board/bench-claims.js) and the bench's numbers (board/bench-order.js).
  // A move says so itself (depth-cols.js claimPairs), whatever the sources do later. A move saved without its claims (before 12-28) claims the pairs it turned: in the sources' own column the other way round,
  // or a man he brought into this column over those below him; a man it only left above or below another is no pair here
  const claims = claimPairs(depth.base.moves),
    says = new Set((depth.base.moves ?? []).filter((m) => m.over || m.under).map((m) => m.key)),
    bare = (key) => moved.has(key) && !says.has(key);
  const turnedPairs = Object.entries(depth.base.cols).flatMap(([pos, col]) => {
    const was = depth.seed?.[pos] ?? [],
      turned = (a, b) =>
        was.includes(a) ? was.includes(b) && was.indexOf(a) > was.indexOf(b) : moved.has(a) && depth.seed !== undefined;
    return col.flatMap((a, i) =>
      col
        .slice(i + 1)
        .filter((b) => (bare(a) || bare(b)) && turned(a, b))
        .map((b) => [a, b]),
    );
  });
  const known = ([a, b]) => claims.some(([x, y]) => x === a && y === b);
  const over = [...claims, ...turnedPairs.filter((p) => !known(p) && !reaches(claims, p[1], p[0]))]
    .map(([a, b]) => [idOf(a), idOf(b)])
    .filter(([a, b]) => a && b);
  const ids = lowered.map(idOf).filter(Boolean);
  // cols: each position's own column, top down, for who is in line at a spot (board/team-need.js): the order read across holds almost everyone
  const cols = Object.fromEntries(
    Object.entries(depth.base.cols).map(([pos, col]) => [pos, col.map(idOf).filter(Boolean)]),
  );
  return {
    ids: chartOrderOf(depth.base).map(idOf).filter(Boolean),
    cols,
    up,
    down,
    ...(ids.length ? { lowered: ids } : {}),
    ...(over.length ? { over } : {}),
  };
}
