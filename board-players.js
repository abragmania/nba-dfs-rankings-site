// The board page's player apply and edit helpers: the override key, the apply of players, the self-check refresh and the row minute step, moved out of board.js.
import { stepMinutes } from "./min-step.js?v=930c0bd3f73c";
import { takeAnswer, overrideKey } from "./slate-refresh.js?v=930c0bd3f73c";
import { loadSlate, renderSources } from "./board-load.js?v=930c0bd3f73c";
import { renderRows } from "./board-render.js?v=930c0bd3f73c";
import { renderPick } from "./board-chips.js?v=930c0bd3f73c";
import { S, toast, api, saves, boardMarks, lineupBar } from "./board.js?v=930c0bd3f73c";

/** The figures a build scores from Adam's overrides, as one string: the panel compares it before and after a build to say
 *  "built before your last projection or ownership change" (stars leave it unchanged). */
export function ovKeyOf() {
  return overrideKey(S.players);
}
/** Takes the override fields from the server's players onto the board's (keeping the season figures and the opponent text). */
export function applyPlayers(players) {
  saves.countSave();
  const a = saves.answerRows(players, takeAnswer); // the server's rows with the answer taken (never a guess), then his changes still on their way over them (board-saves.js)
  // An answer with no player list is an unknown outcome, never "nobody" (review 11-21 F11): the slate is read again and the toast says so.
  if (a.kind === "unknown") {
    toast("The server's answer held no player list, so the slate is read again to show what it holds.", "err");
    if (S.name)
      loadSlate(S.name).catch((e) =>
        toast(`The slate could not be read again (${e.message}); what the server holds is not shown.`, "err"),
      );
    return;
  }
  // His In or Out call can add or drop a man from the server's pool (out-pool.js): when the server's men are not the board's, the slate is read again instead of patched.
  if (a.kind === "reload") {
    if (S.name)
      loadSlate(S.name).catch((e) =>
        toast(`The slate could not be read again (${e.message}); what the server holds is not shown.`, "err"),
      );
    return;
  }
  S.players = a.rows;
  S.held = new Map(
    [...S.held].map(([id, row]) => [
      id,
      row && (a.fresh.has(row.dk_id) ? takeAnswer(row, a.fresh.get(row.dk_id)) : row),
    ]),
  ); // a row waiting on his box takes the answer too
  S.byId = new Map(S.players.map((p) => [p.dk_id, p]));
  renderRows();
  renderPick();
  lineupBar.redraw(); // the News tab shows his applied minutes at once (it reads S.players, which this just updated)
  refreshCheck();
}
let checkTimer = null;
/** The foot's self-check follows a save or a console apply (G65): asked again a moment after the last one, on the site too, whose slate carries the check run in the browser (site-src/shim/site-data.js). */
function refreshCheck() {
  clearTimeout(checkTimer);
  if (!S.slate?.board_check) return;
  checkTimer = setTimeout(async () => {
    const name = S.name;
    try {
      const bc = await api(`/api/board-check/${encodeURIComponent(name)}`);
      if (name === S.name && S.slate) {
        S.slate = { ...S.slate, board_check: bc };
        renderSources();
      }
    } catch (e) {
      console.warn("The board self-check could not be refreshed:", e.message);
    }
  }, 1200);
}
/** A - or + press in a Min cell: the shown whole minute moved by one, kept as his typed minutes like a typed number (boardMarks.setPin, the same path as the Min box). */
export function stepRowMinutes(id, dir) {
  const p = S.byId.get(id),
    v = p ? stepMinutes(p.minutes, dir) : null;
  if (v === null) {
    toast("There is no minutes figure to step from; click the cell and type his minutes.", "err");
    return;
  }
  boardMarks.setPin(id, "m", v);
}
