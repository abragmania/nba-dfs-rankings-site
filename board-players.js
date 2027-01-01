// The board page's player apply and edit helpers: the override key, the apply of players, the self-check refresh and the row minute step, moved out of board.js.
import { stepMinutes } from "./min-step.js?v=42e9ee19e109";
import { takeAnswer, overrideKey } from "./slate-refresh.js?v=42e9ee19e109";
import { loadSlate, renderSources } from "./board-load.js?v=42e9ee19e109";
import { renderRows } from "./board-render.js?v=42e9ee19e109";
import { renderPick } from "./board-chips.js?v=42e9ee19e109";
import { S, toast, api, saves, boardMarks, lineupBar } from "./board.js?v=42e9ee19e109";

/** The figures a build scores from Adam's overrides, as one string: the panel compares it before and after a build to say
 *  "built before your last projection or ownership change" (stars leave it unchanged). */
export function ovKeyOf() {
  return overrideKey(S.players);
}
/** Takes the override fields from the server's players onto the board's (keeping the season figures and the opponent text). draw: how the rows are drawn, at once unless the caller says (board.js gives the console's answers renderRowsSoon). */
export function applyPlayers(players, draw = renderRows) {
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
  draw();
  renderPick();
  lineupBar.redraw(); // the News tab shows his applied minutes at once (it reads S.players, which this just updated)
  refreshCheck();
}
let checkDue = false;
/**
 * The self-check shows only in the pull dropdown's Details, and running it holds the whole app for 4 to 10 seconds (measured 10:05 PM 12-29). So a save or a console apply only marks it due, and it is asked
 * again when Details is open or opened; every pull and every slate read brings a new one anyway. It used to run 1.2 seconds after each change, and his next change waited behind it.
 */
function refreshCheck() {
  checkDue = Boolean(S.slate?.board_check);
}
/**
 * Details opened: the check is asked again when his changes have made the one on show old, or when the slate came with one from before the newest pull or change (its `old`); a newer one already under way
 * is waited for, not asked for twice (its `since`). On the site too, whose slate carries the check run in the browser (site-src/shim/site-data.js).
 */
async function askCheck() {
  const was = S.slate?.board_check;
  if (!was || (!checkDue && !was.old)) return;
  const since = !checkDue && was.old?.since ? `?since=${was.old.since}` : "";
  checkDue = false;
  const name = S.name;
  try {
    const bc = await api(`/api/board-check/${encodeURIComponent(name)}${since}`);
    if (name === S.name && S.slate) {
      S.slate = { ...S.slate, board_check: bc };
      renderSources();
    }
  } catch (e) {
    checkDue = true;
    console.warn("The board self-check could not be refreshed:", e.message);
  }
}
globalThis.document?.addEventListener?.("click", (e) => {
  if (e.target?.closest?.('[data-pn-sec="details"]')) askCheck();
});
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
