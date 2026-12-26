// The games strip's columns, moved out of board.js unchanged (file split, 11-20); one row always since Adam 10:34 AM 12-02.
import { remScale } from "./board-util.js?v=00151198ecf5";

/** The game boxes are always one row (Adam 10:34 AM 12-02: "i never want the list of games to go onto a second row; they should always fit; but when there's only a few games, I don't want the boxes to spread out really wide again").
 *  A box is at most GAME_MAX_REM wide, left-aligned, so 2 to 5 games sit at their natural width and are never stretched. With more games than fit at the full width, every box takes an equal share of the strip and its
 *  contents scale down together (css zoom through --gz, board.css .game) so nothing is cut; GAME_MIN_REM is a box's content at scale 1 (tip, O/U, logo, code, spread, implied points), measured in the browser with the game CSS.
 *  GAP_REM is the strip's gap (board.css .games). GZ_FLOOR is the smallest scale: below it the boxes keep shrinking in width and clip rather than turn unreadable. */
const GAME_MIN_REM = 12.27,
  GAME_MAX_REM = 14.75,
  GAP_REM = 0.5,
  GZ_FLOOR = 0.5;
export function fitGameStrip(el) {
  const n = el.children.length;
  if (!n || !el.clientWidth) return;
  const px = remScale() * 16; // one rem in px at this root size
  const share = (el.clientWidth - (n - 1) * GAP_REM * px) / (n * px); // each box's equal share of the strip, in rem
  const w = Math.min(GAME_MAX_REM, share);
  const gz = Math.max(GZ_FLOOR, Math.min(1, w / GAME_MIN_REM));
  el.style.setProperty("--gz", String(Math.round(gz * 1000) / 1000));
  el.style.gridTemplateColumns = `repeat(${n}, ${Math.floor(w * 100) / 100}rem)`;
}
