// The browser's stand-in for server/slate/q-facts.js: the NBA report's change log and the stored box scores are not on the site, so what each man's odds of playing are worked from was read at publish time
// (site-src/bake.mjs) and is laid on the slate by shim/pull-moves.js. withQFacts therefore returns the slate as it is. The odds themselves turn with the clock in the browser (server/board/q-odds.js).
export const withQFacts = (slate, input) => input;
