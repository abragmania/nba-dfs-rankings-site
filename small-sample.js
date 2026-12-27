// The men whose figures rest on too little, for the Check chip (Adam 3:02 and 3:04 PM 12-24): he looks at them himself; nothing is changed. gamesSeen counts a man's box score games
// (server/minutes/board.js puts the answer on his row as games_seen); smallSampleOf applies the cut-offs. No imports, pure: the page, the server and the public site run it.

/** Fewer games than this on record this season, or with his team, is too few. */
export const FEW_GAMES = 5;
/** Tonight's role (starting or off the bench) resting on this many games or fewer is too few. */
export const FEW_ROLE_GAMES = 2;
/** Back after missing this many of his team's games in a row, with fewer than BACK_PLAYED played since. */
export const BACK_MISSED = 10;
export const BACK_PLAYED = 3;

/**
 * A man's record before the night: { season (games played, every team's), here (those for this team), starts, back: { missed, since } | null }. games: his games this season, oldest first
 * ({ date, team, starter }); teamDates: this team's game days, oldest first. back is the latest run of BACK_MISSED or more of this team's games he missed after playing for it: a run before his
 * first game here is a trade or a signing, which `here` already counts. Pure.
 */
export function gamesSeen(games, teamDates, team) {
  const here = games.filter((g) => g.team === team),
    played = new Set(here.map((g) => g.date));
  let back = null,
    run = 0,
    since = 0,
    seen = false;
  for (const date of teamDates) {
    if (!played.has(date)) {
      run += 1;
      continue;
    }
    if (seen && run >= BACK_MISSED) {
      back = { missed: run, since: 0 };
      since = 0;
    }
    since += 1;
    if (back) back.since = since;
    seen = true;
    run = 0;
  }
  if (seen && run >= BACK_MISSED) back = { missed: run, since: 0 };
  return { season: games.length, here: here.length, starts: games.filter((g) => g.starter).length, back };
}

const count = (n, word) => `${n === 0 ? "no" : n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Why his figures rest on too little, in a few words each; [] with none, for a man Out or given no minutes tonight, and for a row with no count. tag: the same reasons cut to fit the line
 * under his name on the Player list, which the game and tip already take most of. Pure.
 */
export function smallSampleOf(p, tag = false) {
  const s = p?.games_seen;
  if (!s || p.minutes === 0 || p.ours?.playing === false) return [];
  if (s.unmatched) return [tag ? "no box scores" : "box scores not matched to him"];
  if (s.season < FEW_GAMES) return [`${count(s.season, "game")} ${tag ? "played" : "on record"}`];
  const why = [];
  if (s.here < FEW_GAMES) why.push(tag ? count(s.here, `${p.team} game`) : `${count(s.here, "game")} with ${p.team}`);
  if (s.back && s.back.since < BACK_PLAYED) {
    const { since, missed } = s.back;
    const short = since ? `missed ${missed} · ${count(since, "game")} back` : `missed last ${missed}`;
    why.push(tag ? short : `${count(since, "game")} since missing ${missed}`);
  }
  const starting = p.role_tonight === "starter",
    n = starting ? s.starts : s.season - s.starts;
  if (p.role_tonight && n <= FEW_ROLE_GAMES)
    why.push(starting ? count(n, "start") : count(n, tag ? "bench game" : "game") + (tag ? "" : " off the bench"));
  return why;
}
