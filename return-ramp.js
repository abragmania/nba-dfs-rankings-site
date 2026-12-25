// The return ramp (Adam 10:00-10:02 PM 12-10; by his own games once he has one, Adam 3:22 to 3:36 PM 12-21; the table set to what real returns show, Adam 10:29 AM 12-24): a man back from an injury absence plays
// below his usual for a few games while he works his minutes back up. His first game back nothing is known of him yet, so his figure is his usual (the predictor's figure for him without the ramp) times a share by
// how many games he missed (RAMP_TABLE). From his second game back to his tenth it is halfway (OWN_SAY) between what he played in his latest game back and his usual, blowouts and games he left hurt passed over,
// past the games his row lists too (Adam 11:00 AM 12-24, question M-112): on 791 past returns this missed less than the table's share alone (4.6 against 5.2 minutes a game) and less than his usual past the
// listed games (4.5 to 4.8 against 4.9 to 5.1). With no such game yet, the table's share for that game, and his usual past the games his row lists.
//  A return: he missed MIN_GAP or more of his team's games in a row (his latest such run) and most of them he was inactive (or off the box), never a coach's did-not-play run; k counts his games
//  since, tonight the next. The run before his first game here counts only when he was on the team's box (inactive or did-not-play) for most of it (a man who joined later is no return), or when
//  his absence began on another team (tradeAbsences). A did-not-play the day's injury report had as hurt counts as an injury's miss, not the coach's sit (teamSchedule).
//  His games back, to the K_MAX-th, are left out of his normal (easedGames), so a slow return never lowers it. The ramp never raises a man.
//  Only a man who normally plays COMEBACK_MIN or more is eased or shielded (rampReal; Adam 8:50 AM 12-24, question M-109).
//  His why line says it (rampWords) and the team's notes name him (G62).
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the server's reads are server/minutes/ramp-inputs.js. Tests: tests/return_ramp.test.mjs.
import { BLOWOUT_MIN, CUT_OTHERS } from "./role-mean.js?v=3d7fb91ae3d8";
import { TEAM_MINUTES } from "./team-minutes.js?v=3d7fb91ae3d8";

export const MIN_GAP = 3; // games missed in a row that make a return: 1 or 2 missed, game 1 back is 97% of his usual (832 returns, 2025-26 and this season), no ramp
export const K_MAX = 10; // past his tenth game back the ramp is over, whatever he plays
/** From his second game back: how much his usual counts beside what he played in his latest game back. */
export const OWN_SAY = 0.5;
/** An absence is an injury's by what most of its games were: over this share of them. */
export const MOST = 0.5;
/** A run of missed games inside a comeback is a pause in it, not a new return, when it is no more than this share of the absence he is coming back from (comebacks): 3 out after 12 is a pause, 3 after 4 a new hurt. */
export const PAUSE_SHARE = 0.5;
// By games missed (the first row whose `from` he reaches, highest first): his share of his usual in each game back, full after the last one listed. Set to what real returns show (Adam's yes, 10:29 AM 12-24,
// question M-111), the real minutes of men who normally play 15 or more as a share of their normal before the absence, in two measures: 12-10, 1,216 injury returns of 2025-26 and this season (game 1 / 2 / 3:
// 3-5 missed 86 / 96 / 98, 6-10 82 / 88 / 93, 11-20 77 / 87 / 89, 21+ 69 / 76 / 86), and 12-24, 791 returns of 2022-23 to 2024-25 (tools/minutes2_seasons.mjs --study ramp; 3-5 91 / 98 / 96, game 4 97;
// 6-10 84 / 89 / 99, 98; 11-20 80 / 87 / 91, 95, 97; 21+ 69 / 74 / 76, then 86 to 100 by game, 92 over games 4 to 10). Games 1 to 3 pool the two weighted by their returns (1,216 to 791); past game 3 only
// the 12-24 measure has games. A row lists its games while the real share is under about 97%, so after 21+ missed it runs to game 10 at the 92% of games 4 to 10 together (by game 86 to 100 on about 30
// returns each, no climb in them). No row falls from one game to the next.
export const RAMP_TABLE = Object.freeze([
  Object.freeze({ from: 21, back: Object.freeze([0.69, 0.75, 0.82, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92, 0.92]) }),
  Object.freeze({ from: 11, back: Object.freeze([0.78, 0.87, 0.9, 0.95]) }),
  Object.freeze({ from: 6, back: Object.freeze([0.83, 0.88, 0.95]) }),
  Object.freeze({ from: 3, back: Object.freeze([0.88, 0.97]) }),
]);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The table's share of his usual in return game k after `missed` games out, or 1 (under the table's last row, past the games it lists, or bad input). Pure. */
export function rampShare(missed, k) {
  if (!isNum(missed) || !isNum(k) || k < 1 || k > K_MAX) return 1;
  const row = RAMP_TABLE.find((r) => missed >= r.from);
  return row?.back[k - 1] ?? 1;
}

/** The team's games in the boxes given, oldest first: [{ date, real: Map id -> { min (at 240 a team), hurt (marked as a game he left hurt) }, no one in a blowout, played: Set of ids, listed: Map id -> "inactive" | "dnp" }]. A team-game with no minutes played is skipped. A man the box writes as
 *  a did-not-play whom the day's injury report had hurt (hurtOnReport) is "inactive", an injury's miss like any other, never the coach's call. Pure. */
export function teamSchedule(boxes, team) {
  const out = [];
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      if (t?.code !== team) continue;
      const players = t.players ?? [],
        on = players.filter((p) => p?.bbr_id && !p.did_not_play && p.seconds > 0),
        all = on.reduce((s, p) => s + p.seconds / 60, 0),
        real = new Map(
          Math.abs((b.score?.home ?? 0) - (b.score?.away ?? 0)) >= BLOWOUT_MIN
            ? []
            : on.map((p) => [
                p.bbr_id,
                { min: Math.round((p.seconds / 60) * (TEAM_MINUTES / all) * 10) / 10, hurt: Boolean(p.hurt) },
              ]),
        ),
        played = new Set(on.map((p) => p.bbr_id));
      if (!played.size) continue;
      const sat = players.filter((p) => p?.bbr_id && !played.has(p.bbr_id)),
        listed = new Map(sat.map((p) => [p.bbr_id, hurtOnReport(p) ? "inactive" : "dnp"]));
      for (const x of t.inactive ?? []) if (x?.bbr_id && !played.has(x.bbr_id)) listed.set(x.bbr_id, "inactive");
      out.push({ date: String(b.date ?? ""), gid: String(b.game_id ?? ""), played, real, listed });
    }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0));
}

/**
 * One man's return tonight from the team's schedule (teamSchedule's), or null: { missed (games in his latest run of MIN_GAP or more missed), k (tonight's game number back: his games since + 1), at (the
 * index in games of his first game back, games.length when tonight is it), last (his minutes in his latest game back that says what he plays now, only when there is one), best (the most he played in one of those, only when that is more than last) }. Null when he has no such run, the run was mostly did-not-play (a coach's call, not an injury), the run before his first game
 * here was mostly off the team's box (he joined later), or k passes K_MAX. trade: the games he missed in an absence that began on another team and ended with his first game here (tradeAbsences), or
 * null; it stands in place of the run before his first game here. Tonight he plays (the caller asks only for healthy men). Pure.
 */
export function returnOf(games, id, trade = null) {
  const { runs, idx } = absencesOf(games, id, trade),
    last = runs.at(-1);
  if (!last?.hurt) return null; // his latest run is no injury absence (or he was not on the team yet)
  const back = idx.filter((i) => i >= last.at),
    mins = countable(back.map((i) => games[i].real.get(id)).filter(Boolean)),
    own = mins.at(-1),
    best = Math.max(...mins),
    k = back.length + 1;
  return k <= K_MAX
    ? { missed: last.missed, k, at: last.at, ...(isNum(own) ? { last: own } : {}), ...(best > own ? { best } : {}) }
    : null;
}

/** His minutes in the games back that say what he plays now. The left-hurt mark is also on a full game before a night off, so a marked game is passed over only when he played less in it than in the one before, or it is his first. Pure. */
const countable = (games) => games.reduce((out, g) => (g.hurt && !(g.min >= out.at(-1)) ? out : [...out, g.min]), []);

/** Each time he missed MIN_GAP or more of the team's games in a row, oldest first: { runs: [{ missed, at (the index in games of his first game back), hurt (an injury's absence, not the coach's, and he was on the
 *  team) }], idx: [the games he played] }. Arguments as returnOf's. Pure. */
function absencesOf(games, id, trade = null) {
  const idx = games.map((g, i) => (g.played.has(id) ? i : -1)).filter((i) => i >= 0);
  const gaps = []; // [from, to) of each run of missed games: before his first game, between his games, and since his last
  if (!idx.length) gaps.push([0, games.length, true]);
  else {
    gaps.push([0, idx[0], true]);
    for (let j = 1; j < idx.length; j++) gaps.push([idx[j - 1] + 1, idx[j], false]);
    gaps.push([idx.at(-1) + 1, games.length, false]);
  }
  const runs = gaps.map(([a, b, lead]) => {
    const moved = lead && trade !== null,
      missed = moved ? trade : b - a,
      gap = games.slice(a, b),
      listed = gap.filter((g) => g.listed.has(id)).length,
      dnp = gap.filter((g) => g.listed.get(id) === "dnp").length;
    return { missed, at: b, hurt: moved || !(dnp > missed * MOST || (lead && listed < missed * MOST)) };
  });
  return {
    runs: comebacks(
      runs.filter((r) => r.missed >= MIN_GAP),
      idx,
    ),
    idx,
  };
}

/**
 * The runs with each pause in a comeback folded into it (Adam 12-23: back from a long injury, a man sits a game, plays, sits a few, and is still on the way back from that injury). A run of missed games while he is
 * still being eased in (under K_MAX games played since the return) and no more than PAUSE_SHARE of the absence he is coming back from, a rest, a few games sat or a minor knock, is a pause in that comeback: his
 * return stays the long absence's end and he keeps climbing from what he last played. A longer one starts a new return: how long counts as long is the comeback's own absence, no set number of games. runs:
 * oldest first; idx: the games he played. Pure.
 */
function comebacks(runs, idx) {
  const out = [];
  for (const r of runs) {
    const cur = out.at(-1),
      playedBack = cur ? idx.filter((i) => i >= cur.at && i < r.at).length : 0;
    if (cur?.hurt && playedBack < K_MAX && r.missed <= cur.missed * PAUSE_SHARE) continue;
    out.push(r);
  }
  return out;
}

/** Map date -> the date he came back in that return, of the games he was being eased in for this team, after any injury absence this season: his first K_MAX games back. They say how he came back, not what
 *  he normally plays. Arguments as returnOf's. Pure. */
export function easedDates(games, id, trade = null) {
  const { runs, idx } = absencesOf(games, id, trade),
    out = new Map();
  for (const r of runs.filter((x) => x.hurt))
    idx
      .filter((i) => i >= r.at)
      .forEach((i, n) => {
        if (n < K_MAX) out.set(games[i].date, games[r.at].date);
      });
  return out;
}

/** Every man's eased games in the season's boxes: Map "team|id|date" -> the date he came back (easedDates). Each is judged by the games before it alone, so a later box never changes it. Pure. */
export function easedGames(boxes) {
  const teamsOf = new Map(),
    out = new Map();
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? [])
      for (const p of t?.players ?? []) {
        if (!p?.bbr_id || p.did_not_play || !(p.seconds > 0)) continue;
        if (!teamsOf.has(p.bbr_id)) teamsOf.set(p.bbr_id, new Set());
        teamsOf.get(p.bbr_id).add(t.code);
      }
  for (const team of new Set([...teamsOf.values()].flatMap((s) => [...s]))) {
    const games = teamSchedule(boxes, team),
      ids = [...teamsOf].filter(([, s]) => s.has(team)).map(([id]) => id),
      traded = tradeAbsences(
        boxes,
        team,
        ids.filter((id) => teamsOf.get(id).size > 1),
      );
    for (const id of ids)
      for (const [date, from] of easedDates(games, id, traded.get(id) ?? null)) out.set(`${team}|${id}|${date}`, from);
  }
  return out;
}

const HURT = /^(?!Available).*(Injury|Illness|Concussion|Reconditioning)/i;
/** Whether the day's injury report (`listed`, boxes/day-reports.js stampListed) had a man hurt and not Available that day. Pure. */
const hurtOnReport = (p) => typeof p.listed === "string" && HURT.test(p.listed);
/** Whether a man who did not play a game was away hurt: the day's injury report's word where there is one, else whether the box has him inactive. Pure. */
const awayHurt = (p, inactive) => hurtOnReport(p) || (p.listed === undefined && inactive);

/** Each man's games this season as any team's box lists him: Map id -> [{ date, here (this team's), played, hurt }]. Pure. */
function listingsOf(boxes, team, ids) {
  const out = new Map((ids ?? []).filter(Boolean).map((id) => [id, []]));
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      const add = (p, inactive) => {
        if (!out.has(p?.bbr_id)) return;
        const played = !inactive && !p.did_not_play && p.seconds > 0;
        out
          .get(p.bbr_id)
          .push({ date: String(b.date ?? ""), here: t.code === team, played, hurt: !played && awayHurt(p, inactive) });
      };
      for (const p of t?.players ?? []) add(p, false);
      for (const p of t?.inactive ?? []) add(p, true);
    }
  return out;
}

/**
 * The men whose absence began on another team and ended with their first game for this one (or ends tonight): Map id -> the games missed, each team's while its box listed him, from his last game for
 * another team on. It is an absence when MIN_GAP or more were missed, more than half of them hurt (awayHurt) and one or more of those on the other team: a man traded healthy has none, and the games
 * neither team's box lists him for are not counted. Pure.
 */
export function tradeAbsences(boxes, team, ids) {
  const out = new Map();
  for (const [id, games] of listingsOf(boxes, team, ids)) {
    const dates = (here) =>
        games
          .filter((g) => g.played && g.here === here)
          .map((g) => g.date)
          .sort(),
      last = dates(false).at(-1) ?? "",
      first = dates(true)[0] ?? "9999";
    const gap = games.filter((g) => !g.played && g.date > last && g.date < first),
      hurt = gap.filter((g) => g.hurt);
    if (gap.length >= MIN_GAP && hurt.length > gap.length * MOST && hurt.some((g) => !g.here)) out.set(id, gap.length);
  }
  return out;
}

/** The team's ramp input for the predictor's (predictor-inputs.js), as plain JSON: { men: [[id, { missed, k, last, best }]] } (last, best: returnOf's), only the men in a ramp. Pure. */
export function rampInput({ boxes, team, ids }) {
  const games = teamSchedule(boxes, team),
    traded = tradeAbsences(boxes, team, ids);
  const entry = (id) => {
    const r = returnOf(games, id, traded.get(id) ?? null);
    return r
      ? {
          missed: r.missed,
          k: r.k,
          ...(isNum(r.last) ? { last: r.last } : {}),
          ...(isNum(r.best) ? { best: r.best } : {}),
        }
      : null;
  };
  return {
    men: (ids ?? [])
      .filter(Boolean)
      .map((id) => [id, entry(id)])
      .filter(([, r]) => r),
  };
}

/**
 * The input read back for projectTeam: Map id -> { missed, k, share, last }, every man in his comeback (returnOf: his first K_MAX games back), or null with none given. A man here who passes rampReal is never held at 0 by the
 * idle or rotation hold (rotation-tonight.js; Adam 8:33 AM 12-24, question M-107; under COMEBACK_MIN he is held as anyone is, M-109), so a man whose table share is already 1 and who has no game back to go by is kept too; his figure is not eased (holdOf). Pure.
 */
export function rampOf(input) {
  if (!Array.isArray(input?.men)) return null;
  const men = new Map();
  for (const [id, r] of input.men) {
    if (!id || !r || !isNum(r.missed) || !isNum(r.k)) continue;
    const share = rampShare(r.missed, r.k);
    if (isNum(r.last))
      men.set(id, { missed: r.missed, k: r.k, share, last: r.last, ...(isNum(r.best) ? { best: r.best } : {}) });
    else men.set(id, { missed: r.missed, k: r.k, share });
  }
  return men;
}

/**
 * The comeback rules (the ramp's ease, the shield from the idle and sit holds, and so the pause that keeps a comeback going) are for a man who normally plays this many minutes or more (Adam 8:50 AM 12-24,
 * question M-109: "for guys who play this little don't worry about coming back from injury ramp ups. Those only apply to guys who play 15+ minutes consistently"). Under it he is any other bench man.
 */
export const COMEBACK_MIN = 15;

/**
 * Whether a man's normal before his absence reaches COMEBACK_MIN: `normal` is what he plays in the role he usually has (predictor-core.js usualMinutes, Adam's own usual for him first), which leaves out his games
 * back from injury (easedGames) and so stands for what he played before; for a bench man it is his last games dressed, the recent ones. With fewer than CUT_OTHERS games of his own this season outside his
 * games back (his figures' `all`: none, too few kept, or most of them games back), this season cannot say it, so his minutes a game last season (man.past, predictor-inputs.js pastSeason: the
 * season's boxes at 240 a team, CUT_OTHERS games or more) do: a regular hurt early is still a regular (Tobias Harris, 12-23). With neither he is under it. man: the profile's entry. Pure.
 */
export function comebackBar(man, normal) {
  if (!fewOwnGames(man)) return isNum(normal) && normal >= COMEBACK_MIN;
  return pastUsable(man) && man.past.mean >= COMEBACK_MIN;
}

/** Whether this season has too few games of his own outside his games back to judge him on (comebackBar). Pure. */
export function fewOwnGames(man) {
  const all = man?.figs?.all;
  return !(all && all.n >= CUT_OTHERS && all.stay !== "all");
}

/** Whether his last season (man.past) has enough games to judge him on (comebackBar). Pure. */
const pastUsable = (man) => isNum(man?.past?.mean) && isNum(man?.past?.games) && man.past.games >= CUT_OTHERS;

/** Whether a man is under the bar only for lack of data: too few games of his own this season and no usable last season, with no rotation test against him either; named in the team's notes (G62). Pure. */
export const noBarData = (man) => fewOwnGames(man) && !pastUsable(man) && man?.gate?.rotation !== false;

/**
 * Whether a man back from the inactive list is due the comeback rules, the one test for the ramp's ease (holdOf's `real`) and for sparing him the idle and sit holds (rotation-tonight.js): his normal before the
 * absence reaches the bar (comebackBar), and he had a real role, in tonight's five or not failing the rotation test. The inactive list also holds two-way and G League assignments, so a man outside the rotation
 * coming off it is no injury return to shield. man: the profile's entry; normal: comebackBar's. Pure.
 */
export const rampReal = (man, starter = false, normal = null) =>
  comebackBar(man, normal) && (Boolean(starter) || man?.gate?.rotation !== false);

/**
 * How one man on the ramp (m: rampOf's) is eased in, his normal without it being `min`: { missed, k, share, from (min), to, last }, or null for one who has played his normal in a game back, and for a man rampReal does not pass (real false: a man who normally plays under COMEBACK_MIN; men back from the inactive list who were never in the rotation are mostly two-way men, who play more than projected on their return). A bench man of the
 * rotation is eased in like a starter (Adam 1:18 PM 12-21: Luke Kennard at 30 a game after 5 missed). The share takes the same part off his normal and off how far he goes (predictor-core.js). Pure.
 */
export function holdOf(m, min, real = true) {
  if (!m || !real || !(min > 0)) return null;
  if (m.best >= min) return null;
  const own = isNum(m.last),
    to = own ? OWN_SAY * min + (1 - OWN_SAY) * m.last : min * m.share;
  return to < min - 1e-9
    ? { missed: m.missed, k: m.k, share: to / min, from: min, to, ...(own ? { last: m.last } : {}) }
    : null;
}

/** His why-line words (G62), after the change itself: how many he missed, which game back it is, and what his figure comes from. Pure. */
export const rampWords = (r) =>
  `on his return ramp (back from ${r.missed} games out, game ${r.k}: ${isNum(r.last) ? `halfway between the ${r.last.toFixed(1)} he last played and his usual` : `${Math.round(r.share * 100)}% of his usual`})`;
