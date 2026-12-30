// A list of moves on the depth chart laid on a team's minutes inputs in the browser, so the minutes follow a drag without waiting for the server: the Console lays Adam's own list the moment he moves a man
// (layCharts), and the public site a visitor's (site-src/my-minutes.js). What the engine takes from the chart is read again from the moved chart by the engine's own code (chart-read.js).
// Not read again here, as it is learned from box scores the browser does not hold: the predictor's profile of each position, and the role-flip minutes' positions. In the app the server's next read brings them.
import { chartCols } from "./depth-cols.js?v=a9e5fb884b9a";
import { chartBackups, chartOrder, chartOrderOf } from "./chart-read.js?v=a9e5fb884b9a";
import { nameKey } from "./name-key.js?v=a9e5fb884b9a";

/** A team of the Console's inputs with `moves` as its chart's: the list the page shows and drags (`published` beside it: the list as published, which tells a visitor's moves from Adam's on the site,
 *  console-chart.js publishedMoves), tonight's order, and the predictor's order, backups and positions. A man whose move is taken back plays where he did before it (the predictor's `unmoved`).
 *  Changes the team, whose tier must be the caller's own copy. */
export function layDepth(t, moves) {
  const tier = t.tier,
    D = tier.depth;
  // every move counts: in the app his own drag after the tip moves the cut past it (minutes/predictor-inputs.js movesBefore)
  const { moves_before: _cut, ...rest } = D;
  tier.depth = { ...rest, moves, published: D.published ?? D.moves ?? [] };
  const base = chartCols(D.seed, moves),
    keyOf = (id) => tier.men[id]?.key ?? null;

  const rank = new Map(chartOrderOf(base).map((k, i) => [k, i])),
    five = new Set(tier.confirmed?.ids ?? []),
    at = (id) => rank.get(keyOf(id)) ?? Number.MAX_SAFE_INTEGER,
    onBoard = (tier.order ?? []).filter((id) => !id.startsWith("out:"));
  onBoard.sort((a, b) => Number(five.has(b)) - Number(five.has(a)) || at(a) - at(b)); // the five the pages agree on stays ahead, as tonight's order has it (minutes/order.js)
  tier.order = [...onBoard, ...(tier.order ?? []).filter((id) => id.startsWith("out:"))];

  const P = tier.predictor;
  if (!P || P.missing) return;
  const depth = { base, seed: D.seed, men: Object.entries(D.names ?? {}).map(([key, name]) => ({ key, name })) },
    board = Object.entries(tier.men)
      .filter(([id, m]) => !id.startsWith("out:") && m?.key)
      .map(([id, m]) => ({ id, key: m.key }));
  tier.predictor = {
    ...P,
    ...layPositions(P, base, D, board),
    order: chartOrder(depth, board, P.men),
    ...(P.chart ? { chart: { ...P.chart, backup: chartBackups(depth, board, P.men) } } : {}),
  };
}

/** The predictor's positions with the moved chart's: { pos, spots, unmoved }. unmoved: [[id, his listed position or null, his shares or null]] for every moved man, as the server's own (predictor-inputs.js), so a
 *  move taken back later finds them. */
function layPositions(P, base, D, board) {
  const dk = new Map(board.map((b) => [b.key, b.id])),
    held = new Map(P.men.map((m) => [m.key, m.id])),
    pos = new Map(P.pos),
    spots = new Map(P.spots),
    was = new Map((P.unmoved ?? []).map(([id, p, s]) => [id, [p, s]])),
    unmoved = [];
  const put = (map, id, v) => (v ? map.set(id, v) : map.delete(id));
  for (const [key, p] of base.posOf) {
    const id = held.get(dk.get(key)) ?? held.get(`out:${nameKey(D.names?.[key] ?? "")}`);
    if (id === undefined) continue;
    if (base.moved.has(key)) {
      const [p0, s0] = was.get(id) ?? [pos.get(id) ?? null, spots.get(id) ?? null];
      unmoved.push([id, p0, s0]);
      put(pos, id, p);
      put(spots, id, { [p]: 1 }); // his drag says where the man plays, before the play-by-play (predictor-inputs.js spotShares)
    } else if (was.has(id)) {
      const [p0, s0] = was.get(id);
      put(pos, id, p0 ?? p); // no source lists him: the chart's own position, as the server takes it
      put(spots, id, s0);
    }
  }
  return { pos: [...pos], spots: [...spots], unmoved };
}

const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * The team T of the page's model with his whole list of moves in its minutes inputs. Always laid on the inputs as last read from the server (kept as `tier_read` on a laid team), never on an earlier laying;
 * the inputs as read when his list is theirs. T itself when nothing changes. T and the inputs it was made from are not changed.
 */
export function withMoves(T, moves) {
  const read = T.tier_read ?? T.tier;
  if (!read?.depth || read.missing || !Array.isArray(moves) || sameList(moves, T.tier.depth.moves ?? [])) return T;
  const { tier_read: _read, ...rest } = T;
  if (sameList(moves, read.depth.moves ?? [])) return { ...rest, tier: read };
  const t = { ...rest, tier: { ...read }, tier_read: read };
  layDepth(t, structuredClone(moves));
  return t;
}
/** Every team of the Console's model on his own list of moves (S.depth_moves). Changes the model. */
export function layCharts(model) {
  for (const [code, T] of Object.entries(model.TEAMS)) model.TEAMS[code] = withMoves(T, model.ST[code]?.depth_moves);
}
