// Lineups asked for with a screen's temporary what-if on: the Cash ranks' near-best and live lineups (lineup/cash-share-route.js) and the Constellation tab's finishes (lineup/build-route.js, whose
// note says so: Adam 2:10 PM 12-07). The page sends the men sitting, and the Out men playing (never numbers); this re-works them here with the same pure step the page runs (board/whatif-layer.js on the Console's own
// engine), on the Console's inputs and his saved work as the page reads them (GET /console), and lays them on the request's own players. Nothing is written: no scenarios, overrides or what-if file,
// and the layer lives only in the page. The public site runs this in the visitor's browser on its baked inputs (site-src/shim/app-only.js buildInputs).
// What the app keeps between asks is the Console's inputs alone (keptInputs, 12-16: reading them was 0.75 s of every press of Out), never the men sitting or an answer. The Console's own save, preview
// and read are answered from the same kept inputs (console-route.js inputsFor and sendSaved, through the server's one keeper).
import { buildInputs } from "../../site/shim/app-only.js?v=41b61d2b30c6";
import { readScenarios } from "./scenarios.js?v=41b61d2b30c6";
import { USAGE_OFF } from "./console-route.js?v=41b61d2b30c6";
import { makeEngineCache } from "../../site/shim/app-only.js?v=41b61d2b30c6";
import { throwIfCodeFault } from "../lib/bad-input.js?v=41b61d2b30c6";
import { checkLayer, layerOverlay, applyOverlay, changeWords } from "../../whatif-layer.js?v=41b61d2b30c6";

/** The one line a build made under a what-if carries in its note: "Built on a what-if, not the real board: Maxey out; George out." Pure. */
export const whatifBuildLine = (words, problems = []) =>
  `Built on a what-if, not the real board: ${words.join("; ")}.${problems.length ? ` Not worked: ${problems.join("; ")}.` : ""}`;

/** Kept inputs are read again past this age whatever they were read from; every clock step the engine is known to take is part of their key already (minutes/engine-cache.js clockState). */
const INPUTS_MAX_AGE_MS = 5 * 60_000;
/** Slates whose inputs are kept at once, about 2 MB each. */
const INPUTS_KEPT = 2;

/**
 * The usage stand-in of a reader that takes only minutes from the inputs (the board self-check's Console totals, board-check-marks.js): the inputs are built as with a table still loading, and that
 * never turns into a ready table under them, so they may be kept like any other. This one object, never a copy: keptInputs knows it by identity.
 */
export const USAGE_MINUTES_ONLY = Object.freeze({ state: "loading", message: "not needed for minutes" });

/**
 * buildInputs with its answers kept while everything they were read from stands, by the minutes engine's own keeper (minutes/engine-cache.js): the slate data, every file the read touched (the pull,
 * his calls, the depth charts, the lineup and injury reads, the box scores), the engine's clock, and the usage table by the table itself, so a table read again starts over. Called as buildInputs is;
 * keep.inp is the engine read only when one was made for this answer (an answer served from the kept ones made none, and the board's figures then come from their own keeper). Not kept, only built:
 * with a usage table that is not ready (USAGE_MINUTES_ONLY excepted: it is kept under its own keeper), and when the engine's read fails (buildInputs then reads for itself and says why). build:
 * given by the tests. The app's server only (server.js); the public site's inputs are baked.
 */
export function keptInputs({ build = buildInputs, maxAgeMs = INPUTS_MAX_AGE_MS } = {}) {
  const byTable = new WeakMap(); // the usage table's index (or USAGE_MINUTES_ONLY itself) -> its keeper, so a table replaced takes its kept inputs with it
  let last = "nothing asked",
    handOn = null; // the keep of the call under way
  const answer = (slate, slateData, { usage, nowMs, keep = null }) => {
    const plain = (why) => {
      last = `not kept (${why})`;
      return build(slate, slateData, { usage, nowMs, keep });
    };
    const minutesOnly = usage === USAGE_MINUTES_ONLY;
    if (!minutesOnly && usage?.state !== "ready") return plain("the usage table is not ready");
    const tableKey = minutesOnly ? USAGE_MINUTES_ONLY : usage.index;
    if (!byTable.has(tableKey)) {
      const run = (s, data, { nowMs: at, inp }) => build(s, data, { usage, nowMs: at, inp, keep: handOn });
      byTable.set(tableKey, makeEngineCache(run, { maxAgeMs, maxEntries: INPUTS_KEPT }));
    }
    const keeper = byTable.get(tableKey);
    handOn = keep;
    try {
      const inputs = keeper(slate, slateData, { nowMs, ages: false });
      last = keeper.stats().last;
      return inputs;
    } catch (e) {
      throwIfCodeFault(e);
      return plain(e.message);
    } finally {
      handOn = null;
    }
  };
  answer.last = () => last; // "hit" or why not: the tests read it
  return answer;
}

/**
 * The build's players under the layer `list` (the body's whatif): { players, line } with line null when the list is empty or absent; { error } when the list fails its check (the route answers 400).
 * slateData: the slate file (the boundary check's men); players: effectivePlayers' rows for the build; usage: the usage table's state, awaited by the route before its one-build check (null: off);
 * nowMs: the build's clock. Synchronous, so nothing awaits between the route's busy check and its build. Throws only on a fault in our code or an unreadable file, which the route answers.
 */
export function layeredForBuild({ slate, slateData, players, list, usage, nowMs, inputsOf = buildInputs }) {
  // inputsOf: the Console's inputs read (the Cash ranks' kept one; a test gives frozen ones)
  if (list == null || (Array.isArray(list) && !list.length)) return { players, line: null };
  const checked = checkLayer(list, slateData.players);
  if (!checked.ok) return { error: checked.why };
  const inputs = inputsOf(slate, slateData, { usage: usage ?? USAGE_OFF, nowMs }),
    file = readScenarios(slate);
  const scen = { teams: file.teams, applied: { keys: file.applied?.keys ?? {} } };
  const byId = new Map(players.map((p) => [String(p.dk_id), p]));
  const overlay = layerOverlay(inputs, scen, checked.changes, { teamOf: (id) => byId.get(id)?.team ?? null, nowMs });
  const words = changeWords(checked.changes, (id) => byId.get(id)?.name ?? id);
  return {
    players: Object.assign(applyOverlay(players, overlay), { ownModel: players.ownModel }),
    line: whatifBuildLine(words, overlay.problems),
  };
}
