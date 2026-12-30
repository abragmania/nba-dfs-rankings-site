// Stands in on the public site for the app modules that read outside sites, raw pulls or standings files (tools/publish.mjs names which).
// server.js imports them, and never reaches them here: the stand-in answers the card routes from baked files, the app's watchers are
// never started, and buildInputs reads the console's inputs that were baked at publish.
import fs from "./fs.js?v=bffb2e516b68";
import { dataDir } from "./log.js?v=bffb2e516b68";
import { laidInputs } from "../my-minutes.js?v=bffb2e516b68";

const never = (what) => () => {
  throw new Error(`${what} runs only in the app on the computer.`);
};

export const startStandingsWatch = never("The standings watcher");
export const startUsageWarm = never("The usage warm-up");
export const getPlayerLog = never("The player log lookup");
export class PlayerLogError extends Error {}
export const withSeasonFigures = never("The season figures reader");
export const seasonUsageTable = never("The season usage reader");
export const handlePlayerUsage = never("The usage lookup");
/** The started column's box score join reads the stored boxes: app only (the site's card logs are baked with it at publish). */
export const logWithStarts = never("The started column box score join");
/** What shows a trade reads the stored boxes: the men it settles (the headshot ids) were matched at publish, so here nothing shows one. */
export const movesNow = () => null;
export const handlePullStatus = never(
  "The app's pull status (the site's status block reads GitHub and its own baked files, site-src/site-pull.js)",
);
/** GM Mode's missed games and comebacks are counted from the stored boxes: here static-api.js answers with the ones baked at publish (gm.json). */
export const handleGm = never("GM Mode's count from the box scores");
/** The minutes page's games come from the stored boxes: here static-api.js answers with the ones baked at publish (why-games.json). */
export const handleWhy = never("The minutes page's read of the box scores");
/** Our minutes engine's reads run at publish, not in the browser: its routes are unknown paths (404) here, but for the page's role marks, In and typed minutes, which static-api.js answers first (../my-minutes.js);
 *  the board's figures are the ones baked in site.json, a team he changed worked again (static-api.js hands makeServer an ourProjection). */
export const minutesHandler = () => null;
/** The site has no tip snapshot to make again (a team he changes is worked on every read, ../my-minutes.js): the empty shape the console route reads. */
export const markHisEdits = () => ({ marked: [], notes: [] });
/** Same: no tip record is kept on the site, and the console route ignores what this answers. */
export const keepTipRecords = () => {};
/** The console's Bench+ suggestions are baked into the console inputs at publish (site-src/bake.mjs), so nothing is added here. */
export const consoleBenchPlus = () => {};
export const withOurProjection = never("Our minutes engine");
export const primeTotals = never("Our minutes engine's totals fetch");
export const startSnapshotRefresh = never("Our minutes engine's snapshot refresh");
export const makeEngineCache = never("Our minutes engine's kept answer");
export const handlePullNow = never(
  "The app's Pull now (the site's button asks GitHub's cloud job instead, site-src/site-pull.js)",
);
/** Our ownership model is fitted on the computer; the site reads the fit baked with the slate (static-api.js), and makeServer is given no refit here. */
export const refitOwnership = never("Our ownership model's refit");
/** The Cons column reads two seasons of stored boxes: here each man's figure comes with the season figures baked at publish (static-api.js), and makeServer is given no reader. */
export const withMinutesSwing = never("The minutes consistency reader");
/** The New min column's model is fitted on the stored boxes: here its figures are worked from the fit pack baked with the slate by the app's own code (static-api.js siteNewMinutes, server/minutes2/new-min-of.js). */
export const withNewMinutes = never("The New min column's model");
/** What the floors are made from, read from the same boxes: baked beside it (static-api.js bakedLows). */
export const withMinutesLows = never("The floors' box score reader");

/**
 * The board's usual minutes read raw pulls in the app. Here the slate-level half (the pull read, and any line it adds to missing) comes from
 * the baked figures.json's `usual`, applied at the same step as the app's so the missing list keeps the app's order; each man's figure comes
 * with the season figures (static-api.js). With no figures file the slate passes through.
 */
export function withUsualMinutes(slate, slateData) {
  const file = `${dataDir()}/slates/${slate}/figures.json`;
  const usual = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file))?.usual : null;
  if (!usual) return slateData;
  return {
    ...slateData,
    ...(usual.min_usual_pull ? { min_usual_pull: usual.min_usual_pull } : {}),
    ...(usual.missing?.length ? { missing: [...(slateData.missing ?? []), ...usual.missing] } : {}),
  };
}

/** The console's inputs as baked at publish, this browser's own role marks, In and typed minutes laid on (../my-minutes.js), without the bake's own mark (desktop_bake: which read the next bake may carry). A missing file throws, which the console route answers with its own sentence. */
export const buildInputs = (slate) => {
  fs.readFileSync(`${dataDir()}/slates/${slate}/console-inputs.json`); // throws the missing file's own error
  const { desktop_bake: _mark, ...inputs } = laidInputs(slate);
  return inputs;
};
