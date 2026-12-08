// A build made under the page's temporary what-if layer (Adam 2:10 PM 12-07, item C: "builds made while a what-if is on should say so on the build"). The page sends the layer's changes with the
// build (never numbers); this re-works them here with the same pure step the page runs (board/whatif-layer.js on the Console's own engine), on the Console's inputs and his saved work as the page
// reads them (GET /console), and lays them on the build's own players. Nothing is written: no scenarios, overrides or what-if file, and nothing is kept on the server after the answer; the layer lives
// only in the page. The public site runs this in the visitor's browser on its baked inputs (site-src/shim/app-only.js buildInputs).
import { buildInputs } from "../../site/shim/app-only.js";
import { readScenarios } from "./scenarios.js";
import { USAGE_OFF } from "./console-route.js";
import { checkLayer, layerOverlay, applyOverlay, changeWords } from "../board/whatif-layer.js";

/** The one line a build made under a what-if carries in its note: "Built on a what-if, not the real board: Maxey out; Oubre starts for George." Pure. */
export const whatifBuildLine = (words, problems = []) => `Built on a what-if, not the real board: ${words.join("; ")}.${problems.length ? ` Not worked: ${problems.join("; ")}.` : ""}`;

/**
 * The build's players under the layer `list` (the body's whatif): { players, line } with line null when the list is empty or absent; { error } when the list fails its check (the route answers 400).
 * slateData: the slate file (the boundary check's men); players: effectivePlayers' rows for the build; usage: the usage table's state, awaited by the route before its one-build check (null: off);
 * nowMs: the build's clock. Synchronous, so nothing awaits between the route's busy check and its build. Throws only on a fault in our code or an unreadable file, which the route answers.
 */
export function layeredForBuild({ slate, slateData, players, list, usage, nowMs, inputsOf = buildInputs }) { // inputsOf: the Console's inputs read (a test gives frozen ones)
  if (list == null || (Array.isArray(list) && !list.length)) return { players, line: null };
  const checked = checkLayer(list, slateData.players);
  if (!checked.ok) return { error: checked.why };
  const inputs = inputsOf(slate, slateData, { usage: usage ?? USAGE_OFF, nowMs }), file = readScenarios(slate);
  const scen = { teams: file.teams, applied: { keys: file.applied?.keys ?? {} } };
  const byId = new Map(players.map((p) => [String(p.dk_id), p]));
  const overlay = layerOverlay(inputs, scen, checked.changes, { teamOf: (id) => byId.get(id)?.team ?? null, nowMs });
  const words = changeWords(checked.changes, (id) => byId.get(id)?.name ?? id);
  return { players: Object.assign(applyOverlay(players, overlay), { ownModel: players.ownModel }), line: whatifBuildLine(words, overlay.problems) };
}
