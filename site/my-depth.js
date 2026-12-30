// A visitor's own drags on the Console's depth chart, on the public site (my-minutes.js keeps them and works the team again). In the app the whole list of moves is saved on the standing chart and the engine
// works the team from it; here only his difference from the published list is kept, and what the engine takes from the chart is read again from the moved chart by the same code (slate/chart-read.js).
// Not read again here, as it is learned at publish from box scores the browser does not hold: the predictor's profile of each position, and the role-flip minutes' positions.
import { chartCols, sameMove } from "../depth-cols.js?v=d075b20821cb";
import { chartBackups, chartOrder, chartOrderOf } from "../server/slate/chart-read.js?v=d075b20821cb";
import { nameKey } from "../server/lib/names.js?v=d075b20821cb";

/** What to keep after a send: the moves of `next` (his whole list) that are not as published. A man dragged back by Undo follows the published chart again. Pure. */
export function diffMoves(next, published) {
  const pub = new Map((published ?? []).map((m) => [m.key, m]));
  return next.filter((m) => !pub.has(m.key) || !sameMove(m, pub.get(m.key)));
}
/** The moves in force: his own man by man, every other man as published, replayed in the order they were made (the chart replays them one by one). Pure. */
export function mergeMoves(published, mine) {
  const pub = published ?? [];
  if (!mine?.length) return pub;
  const his = new Set(mine.map((m) => m.key));
  return [...pub.filter((m) => !his.has(m.key)), ...mine].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** A team of the Console's inputs with `moves` as its chart's: the list the page shows and drags (`published` beside it: Adam's own list, which tells the visitor's moves from his, server/board/console-chart.js
 *  publishedMoves), tonight's order, and the predictor's order, backups and moved men's positions. Changes the team. */
export function layDepth(t, moves) {
  const tier = t.tier,
    D = tier.depth;
  // every move counts: in the app his own drag after the tip moves the cut past it (minutes/predictor-inputs.js movesBefore)
  const { moves_before: _cut, ...rest } = D;
  tier.depth = { ...rest, moves, published: D.moves ?? [] };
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
  const dk = new Map(board.map((b) => [b.key, b.id])),
    held = new Map(P.men.map((m) => [m.key, m.id])),
    pos = new Map(P.pos),
    spots = new Map(P.spots);
  for (const key of base.moved) {
    const id = held.get(dk.get(key)) ?? held.get(`out:${nameKey(D.names?.[key] ?? "")}`),
      p = base.posOf.get(key);
    if (id === undefined || !p) continue;
    pos.set(id, p);
    spots.set(id, { [p]: 1 }); // his drag says where the man plays, before the play-by-play (predictor-inputs.js spotShares)
  }
  tier.predictor = {
    ...P,
    pos: [...pos],
    spots: [...spots],
    order: chartOrder(depth, board, P.men),
    ...(P.chart ? { chart: { ...P.chart, backup: chartBackups(depth, board, P.men) } } : {}),
  };
}
