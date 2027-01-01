// A visitor's own drags on the Console's depth chart, on the public site (my-minutes.js keeps them and works the team again). In the app the whole list of moves is saved on the standing chart and the engine
// works the team from it; here only his difference from the published list is kept, and it is laid on the team's inputs by the Console's own code (server/board/depth-lay.js layDepth, whose head names what
// is not read again).
import { sameMove } from "../depth-cols.js?v=e7dc6eeb05b0";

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
