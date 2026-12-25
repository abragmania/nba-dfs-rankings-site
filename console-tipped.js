// Whether a team's game has started, on the page. His own edits stay open on a started team (Adam 7:08 PM 12-17, reversing 11-21 for his edits: the server makes its figures again at his edit,
// minutes/snapshot.js markHisEdit); this answer is for what still turns on the tip (GM Mode, the what-if layer, the card's unsure line). The one tip rule (server/slate/slate-times.js teamCut, which
// the server applies whole to the inputs' locked and open) on the inputs the page holds: the inputs' own word (whatif-rule.js teamTipped: locked and not open when they were read), or the team's own
// game tip (teamCut's "tip", read the same way, board-util.js tipMs) passed by the page's clock since. Pure; runs in the browser, which is served server/board/ only, so slate-times.js is not imported here.
import { teamTipped } from "./whatif-rule.js?v=ddf849cd8311";
import { slateRefMs, tipMs } from "./board-util.js?v=ddf849cd8311";

/** Whether team `code`'s game has started at nowMs: the inputs' word, else its own tip passed (teamCut "tip"), else with no readable tip the slate's lock passed. False with no inputs. inputs: the console
 *  inputs ({ slate, locked, open, games }) or the board's slate.json read ({ slate: its name, games, lock }). Pure. */
export function teamStarted(inputs, code, nowMs = Date.now()) {
  if (!inputs || !code) return false;
  if (teamTipped(inputs, code)) return true;
  const ref = slateRefMs(String(inputs.slate ?? ""));
  if (ref === null) return false;
  const at = (s) => (typeof s === "string" ? tipMs(s, ref + 6 * 3600e3) : NaN),
    g = (Array.isArray(inputs.games) ? inputs.games : []).find((x) => x?.away === code || x?.home === code);
  const own = at(g?.tip),
    ms = Number.isFinite(own) ? own : at(inputs.lock); // as slate-times.js teamCut: his game row's tip, else the slate's lock (the board passes slate.json's)
  return Number.isFinite(ms) && nowMs >= ms;
}
