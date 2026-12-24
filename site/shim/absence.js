// The browser's stand-in for server/boxes/absence.js: the stored box scores are not on the site, so each injured man's missed games were counted at publish time (site-src/bake.mjs) and are laid on the slate
// by shim/pull-moves.js. withAbsence therefore returns the slate as it is.
export const withAbsence = (slate, input) => input;
/** The New min column's season reader (server/minutes2/features.js readSeason) names it; the site never reads the stored boxes, so it is never called here (the night's fit pack carries what was read). */
export const injuredStatus = () => {
  throw new Error("Reading the day reports of the stored box scores runs only in the app on the computer.");
};
