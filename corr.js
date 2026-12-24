// CORR chips (Adam, 2026-11-04): inside one lineup, a game is a game stack when the lineup holds men from BOTH teams of that
// game (one against one counts); every man of the lineup from that game wears a CORR chip, and each game stack has its own
// colour, by order in the lineup (the first man's game first), never by team. Two teammates with nobody from the other side
// are not a stack. A man with no game (or no team) gets no chip. Pure: tested in node.

/** A small fixed palette that avoids the app's warning red and amber and stays readable on every team tint. */
export const CORR_COLOURS = ["#35d0ff", "#c08bff", "#ff7ac6", "#5eeac4"];

/**
 * men: the lineup's men in the order shown (a null or stale entry is skipped). Returns a Map dk_id -> { n, colour }, n the
 * stack's place (0 for the first stack in the lineup). A fifth stack in one lineup cannot happen (eight men), the palette has four.
 */
export function gameStacks(men) {
  const teams = new Map(); // game -> Set of teams
  for (const p of men) {
    if (!p || p.stale || p.game == null || p.team == null) continue;
    if (!teams.has(p.game)) teams.set(p.game, new Set());
    teams.get(p.game).add(p.team);
  }
  const place = new Map(); // game -> n, in order of first man
  const out = new Map();
  for (const p of men) {
    if (!p || p.stale || p.game == null || (teams.get(p.game)?.size ?? 0) < 2) continue;
    if (!place.has(p.game)) place.set(p.game, place.size);
    const n = place.get(p.game);
    out.set(p.dk_id, { n, colour: CORR_COLOURS[n % CORR_COLOURS.length] });
  }
  return out;
}

/** The fewest games a slate needs before any CORR chip is drawn (Adam 1:52 PM 12-04): on a short slate nearly every lineup is a stack, so the chip says nothing. One number, every view. */
export const CORR_MIN_GAMES = 5;
/** Whether CORR chips show on a slate of nGames games; an unknown count (not a finite number) shows none. Pure. */
export const corrOn = (nGames) => Number.isFinite(nGames) && nGames >= CORR_MIN_GAMES;
const counted = new WeakMap();
/** How many different games the men in `players` (a Map's values or an array of board rows) play in; cached on a Map (the board's byId) so a screen of 150 cards counts once. */
export function gameCountOf(players) {
  const src = players instanceof Map ? players : null;
  if (src && counted.has(src)) return counted.get(src);
  const n = new Set([...(src ? src.values() : players)].map((p) => p?.game).filter((g) => g != null && g !== "")).size;
  if (src) counted.set(src, n);
  return n;
}
/** The game stacks of one lineup as the CORR chips draw them: the stacks when the slate has CORR_MIN_GAMES games or more, else none. */
export const chipStacks = (men, nGames) => (corrOn(nGames) ? gameStacks(men) : new Map());
