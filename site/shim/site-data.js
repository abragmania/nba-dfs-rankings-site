// What the public site answers where the app reads the box store and runs the board's self-check. Stands in for server/boxes/freshness.js and
// server/slate/board-check-route.js (tools/publish.mjs names which). The box score freshness answer is the one baked with the slate (site.json,
// as of the publish); the self-check is the app's own checkBoard, run here on the board as this visitor sees it (his overrides and the baked lineup read included).
// The foot also carries the lines the bake wrote about what it carried or could not make (site-src/site-doc.js footLines): they ride on the check's `exempt_lines`
// (the foot shows them in the note style, and no head line changes), or on its problem sentence when the check could not run.
import fs, { readRaw } from "./fs.js?v=c70078625166";
import { dataDir } from "./log.js?v=c70078625166";
import { footLines } from "../site-doc.js?v=c70078625166";
import { layerLines } from "../layers.js?v=c70078625166";
import { ownLines } from "../my-minutes.js?v=c70078625166";
import { checkBoard } from "../../server/slate/board-check.js?v=c70078625166";
import { aliasCheck } from "../../server/lib/aliases.js?v=c70078625166";
import { readOverrides } from "../../server/slate/overrides.js?v=c70078625166";
import { readNewsLineups } from "../../server/slate/news-lineups.js?v=c70078625166";
import { consoleMarksOf } from "../../server/slate/board-check-marks.js?v=c70078625166";

/** The slate's baked site.json, or null when this page holds none. */
export function siteDoc(slate) {
  const file = `${dataDir()}/slates/${slate}/site.json`;
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : null;
}

let latestBox = null; // the freshness answer of the slate read last: it is the store's, not a slate's
const unknown = (nowMs, why) => ({
  checked_at: new Date(nowMs).toISOString(),
  state: "unknown",
  ok: false,
  stale: [],
  why,
  season: null,
});

export const withBoxFreshness = (data, { nowMs = Date.now() } = {}) => {
  const site = data?.slate ? siteDoc(data.slate) : null;
  const box = site?.box_freshness ?? unknown(nowMs, "the box scores were not checked when this slate was published");
  latestBox = box;
  return { ...data, box_freshness: box };
};
export const readBoxFreshness = ({ nowMs = Date.now() } = {}) =>
  latestBox ?? unknown(nowMs, "the box scores were not checked when this site was published");

const askedMarks = new Set(); // the slates whose last check had a team off 240, so it read the Console's inputs
/** Whether a check of the slate since the last call asked what his marks add, which needs the Console's inputs in memory (static-api.js loads them then, never for a board with no team off 240). */
export const tookMarks = (slate) => askedMarks.delete(slate);
/** consoleMarksOf, noting that it was asked. */
function marksAsked(slate, nowMs) {
  const marksOf = consoleMarksOf(slate, nowMs);
  return (team) => {
    askedMarks.add(slate);
    return marksOf(team);
  };
}

/** The self-check of a built slate, as server/slate/board-check-route.js runBoardCheck: never throws, a failure to run is itself an answer. */
export function runBoardCheck(slate, built, nowMs) {
  let overrides = null,
    overridesProblem = null;
  try {
    overrides = readOverrides(slate);
  } catch (e) {
    if (!e?.code?.startsWith?.("OVERRIDES_")) throw e;
    overridesProblem = e.message;
  }
  // The baked notes, then a line for each of his files that moved after this visitor's last change (layers.js).
  const doc = siteDoc(slate);
  const lines = [
    ...footLines(doc),
    ...["overrides", "scenarios"].flatMap((k) =>
      layerLines(slate, k, readRaw(`${dataDir()}/slates/${slate}/${k}.json`)),
    ),
    ...ownLines(slate),
  ];
  // What the app's check reads from the computer, baked at publish (site-src/bake-site.mjs checkPart): the depth charts' ages and refresh lines, and the minutes scoreboard line.
  const minutes = doc?.check
    ? {
        minutes_line: doc.check.minutes_line,
        ...(typeof doc.check.rate_line === "string"
          ? { rate_line: doc.check.rate_line, rate_flag: Boolean(doc.check.rate_flag) }
          : {}),
      }
    : {}; // rate: the DK/min watch as baked (question M-10)
  try {
    const r = checkBoard({
      slate: built,
      overrides,
      overridesProblem,
      lineups: readNewsLineups(slate),
      ...(doc?.check?.depth ? { depth: doc.check.depth } : {}),
      ...(doc?.check?.resend ? { resend: doc.check.resend } : {}),
      // team_240's Console total without his marks, worked here as the app works it: on the site buildInputs is the baked inputs with this visitor's typed minutes, In and role
      // marks laid on (shim/app-only.js), and the scenarios are his own, so a team he changed is judged on his changes, not on the publish's
      marksOf: marksAsked(slate, nowMs),
      aliases: aliasCheck(),
      ...(doc?.check?.names ? { names: doc.check.names } : {}),
      nowMs,
    }); // names: the names check as baked; the player alias book as baked (static-api.js seeds it), as the app's check reads it
    return { ...r, exempt_lines: [...(r.exempt_lines ?? []), ...lines], ...minutes };
  } catch (e) {
    console.error("board self-check could not run", e);
    return {
      slate,
      checked_at: new Date(nowMs).toISOString(),
      problem: `the board self-check could not run (${e.message})${lines.length ? `. ${lines.join(" ")}` : ""}`,
      failures: [],
      conflicts: [],
      unchecked: [],
      exempt: [],
      failure_lines: [],
      conflict_lines: [],
      unchecked_lines: [],
      exempt_lines: [],
      men: null,
      ok: false,
      ...minutes,
    };
  }
}
export const runAndLogOnChange = (slate, built, nowMs) => runBoardCheck(slate, built, nowMs);

/** GET /api/board-check/<slate>: the check on the slate as shown now. */
export async function handleBoardCheck(req, res, slate, { send, fail, build, now }) {
  if (req.method !== "GET") return fail(res, 405, "METHOD", "GET only.");
  const built = await build(res, slate);
  if (!built) return;
  return send(res, 200, runBoardCheck(slate, built, now()));
}
