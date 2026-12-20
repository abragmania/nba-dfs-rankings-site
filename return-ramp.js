// The return ramp (Adam 10:00-10:02 PM 12-10; on since his yes of 9:35 AM 12-11): a man back from an injury absence plays below his usual for a few games while he works his minutes back up, so his
// figure in return game k is his usual (the predictor's figure for him without the ramp) times a share that starts by how many games he missed and climbs gently back to 1: share = 1 - (1 - start) x climb^(k - 1).
//  A return: he missed MIN_GAP or more of his team's games in a row (his latest such run) and most of them he was inactive (or off the box), never a coach's did-not-play run; k counts his games
//  since, tonight the next. The run before his first game here counts only when he was on the team's box (inactive or did-not-play) for most of it (a man who joined later is no return), or when
//  his absence began on another team (tradeAbsences). A did-not-play the day's injury report had as hurt counts as an injury's miss, not the coach's sit (teamSchedule).
//  In games 2 to OWN_K_MAX back what he has played in them counts for OWN_W of it (holdOf). The ramp never raises a man.
//  His why line says "back from N games out, game k: x% of his usual" and the team's notes name him (G62).
// Pure, no file or environment reads (the page loads predictor-core.js, which imports this file); the server's reads are server/minutes/ramp-inputs.js. Tests: tests/return_ramp.test.mjs.
export const MIN_GAP = 3; // games missed in a row that make a return: 1 or 2 missed, game 1 back is 97% of his usual (832 returns, 2025-26 and this season), no ramp
export const K_MAX = 10; // past his tenth game back the ramp is over, whatever the share
// Only a man with a real role: his own figure tonight, before the team is fitted to 240, at least this (a full bench that cuts a regular's figure says nothing of his role). Men projected low who come back from a run on the inactive list are mostly two-way and G League men, who played MORE
// than projected on their return (this season's replay: 143 such games under 10 minutes projected, actual 1.39 times the figure). Floors 15, 20 and 25 were replayed; 25 was the pick.
export const RAMP_FLOOR = 25;
// By games missed (the first row whose `from` he reaches, highest first): his game-1 share of his usual and the climb (the part of the gap left after each game). Shape fit 12-10 to 1,216 injury
// returns of 2025-26 and this season (data/boxes; minutes at 240 a team, his usual his role games before the absence without blowouts, against what men with no absence play on the same footing):
// game 1 / 2 / 3 / 4 / 5 measured 3-5 missed 86 / 96 / 98 / 96 / 96 (184 returns), 6-10 82 / 88 / 93 / 97 / 93 (117), 11-20 77 / 87 / 89 / 91 / 94 (67), 21+ 69 / 76 / 86 / 86 / 92 (16);
// fitted starts 0.88, 0.83, 0.78, 0.73 with climbs 0.5, 0.65, 0.7, 0.8. The predictor's own figure already holds part of the drop (R25 and his season means), so the depth is set on the replay
// (R28; 2025-26 from 12-22 and this season, picked on each season's earlier half of nights): three quarters of the measured gap, the starts below, the climbs as measured.
export const RAMP_TABLE = Object.freeze([
  Object.freeze({ from: 21, start: 0.7975, climb: 0.8 }),
  Object.freeze({ from: 11, start: 0.835, climb: 0.7 }),
  Object.freeze({ from: 6, start: 0.8725, climb: 0.65 }),
  Object.freeze({ from: 3, start: 0.91, climb: 0.5 }),
]);
// Picked on the earlier half of 2025-26's nights in the real predictor (mean miss of the men held, 0 / 0.2 / 0.3 / 0.4 / 0.5 / 0.6: 4.777 / 4.579 / 4.522 / 4.510 / 4.540 / 4.598); the later half
// agreed, 4.718 to 4.411. A lower weight for a man who starts tonight and started none of his games back did not clearly win (39 such men, 4.245 off, 4.659 at 0.4, standard error 0.59).
export const OWN_W = 0.4;
export const OWN_K_MAX = 3; // from game 4 back the ramp alone: his own games back made the miss no smaller there (2025-26, 1,451 man-games)
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** His share of his usual in return game k after `missed` games out, or 1 (no ramp: under the table's last row, past K_MAX, or bad input). Pure. */
export function rampShare(missed, k) {
  if (!isNum(missed) || !isNum(k) || k < 1 || k > K_MAX) return 1;
  const row = RAMP_TABLE.find((r) => missed >= r.from);
  return row ? 1 - (1 - row.start) * row.climb ** (k - 1) : 1;
}

/** The team's games in the boxes given, oldest first: [{ date, played: Map id -> true, listed: Map id -> "inactive" | "dnp" }]. A team-game with no minutes played is skipped. A man the box writes as
 *  a did-not-play whom the day's injury report had hurt (hurtOnReport) is "inactive", an injury's miss like any other, never the coach's call. Pure. */
export function teamSchedule(boxes, team) {
  const out = [];
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      if (t?.code !== team) continue;
      const players = t.players ?? [],
        played = new Set(players.filter((p) => p?.bbr_id && !p.did_not_play && p.seconds > 0).map((p) => p.bbr_id));
      if (!played.size) continue;
      const sat = players.filter((p) => p?.bbr_id && !played.has(p.bbr_id)),
        listed = new Map(sat.map((p) => [p.bbr_id, hurtOnReport(p) ? "inactive" : "dnp"]));
      for (const x of t.inactive ?? []) if (x?.bbr_id && !played.has(x.bbr_id)) listed.set(x.bbr_id, "inactive");
      out.push({ date: String(b.date ?? ""), gid: String(b.game_id ?? ""), played, listed });
    }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0));
}

/**
 * One man's return tonight from the team's schedule (teamSchedule's), or null: { missed (games in his latest run of MIN_GAP or more missed), k (tonight's game number back: his games since + 1), at (the
 * index in games of his first game back, games.length when tonight is it) }. Null when he has no such run, the run was mostly did-not-play (a coach's call, not an injury), the run before his first game
 * here was mostly off the team's box (he joined later), or k passes K_MAX. trade: the games he missed in an absence that began on another team and ended with his first game here (tradeAbsences), or
 * null; it stands in place of the run before his first game here. Tonight he plays (the caller asks only for healthy men). Pure.
 */
export function returnOf(games, id, trade = null) {
  const idx = games.map((g, i) => (g.played.has(id) ? i : -1)).filter((i) => i >= 0);
  const runs = []; // [from, to) of each run of missed games: before his first game, between his games, and since his last
  if (!idx.length) runs.push([0, games.length, true]);
  else {
    runs.push([0, idx[0], true]);
    for (let j = 1; j < idx.length; j++) runs.push([idx[j - 1] + 1, idx[j], false]);
    runs.push([idx.at(-1) + 1, games.length, false]);
  }
  for (let r = runs.length - 1; r >= 0; r--) {
    const [a, b, lead] = runs[r],
      moved = lead && trade !== null,
      missed = moved ? trade : b - a;
    if (missed < MIN_GAP) continue;
    const gap = games.slice(a, b),
      listed = gap.filter((g) => g.listed.has(id)).length,
      dnp = gap.filter((g) => g.listed.get(id) === "dnp").length;
    if (!moved && (dnp * 2 > missed || (lead && listed * 2 < missed))) return null; // his latest run is no injury absence (or he was not on the team yet)
    const k = idx.filter((i) => i >= b).length + 1;
    return k <= K_MAX ? { missed, k, at: b } : null;
  }
  return null;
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
    if (gap.length >= MIN_GAP && hurt.length * 2 > gap.length && hurt.some((g) => !g.here)) out.set(id, gap.length);
  }
  return out;
}

/** What he has played in his games back: { mean (minutes a game), games (how many) }, or null with none. apps: his games this season, oldest first ([{ date, team, min }], minutes at 240 a team); from:
 *  the date of his first game back. Pure. */
export function ownBack(apps, team, from) {
  const back = (apps ?? []).filter((g) => g.team === team && g.date >= from);
  if (!back.length) return null;
  return { mean: Math.round((back.reduce((s, g) => s + g.min, 0) / back.length) * 1000) / 1000, games: back.length };
}

/** The team's ramp input for the predictor's (predictor-inputs.js), as plain JSON: { men: [[id, { missed, k, own (ownBack's, in games 2 to OWN_K_MAX back) }]] }, only the men in a ramp. apps: Map id ->
 *  his games this season. Pure. */
export function rampInput({ boxes, team, ids, apps }) {
  const games = teamSchedule(boxes, team),
    traded = tradeAbsences(boxes, team, ids);
  const entry = (id) => {
    const r = returnOf(games, id, traded.get(id) ?? null);
    if (!r) return null;
    const back = r.k >= 2 && r.k <= OWN_K_MAX ? ownBack(apps.get(id), team, games[r.at].date) : null;
    return { missed: r.missed, k: r.k, ...(back ? { own: back } : {}) };
  };
  return {
    men: (ids ?? [])
      .filter(Boolean)
      .map((id) => [id, entry(id)])
      .filter(([, r]) => r),
  };
}

/** The input read back for projectTeam: Map id -> { missed, k, share, own ({ mean, games }, only with his own games back read) } (only men with a share under 1), or null with none given. Pure. */
export function rampOf(input) {
  if (!Array.isArray(input?.men)) return null;
  const men = new Map();
  for (const [id, r] of input.men) {
    if (!id || !r || !isNum(r.missed) || !isNum(r.k)) continue;
    const share = rampShare(r.missed, r.k);
    if (share < 1 - 1e-9) men.set(id, { missed: r.missed, k: r.k, share, ...(isNum(r.own?.mean) ? { own: r.own } : {}) });
  }
  return men;
}

/**
 * Where one man on the ramp (m: rampOf's) is held, his figure without it being `min`: { missed, k, share, from (min), to }, or null when his figure is under RAMP_FLOOR. With his games back read
 * (m.own), what he has played in them counts for OWN_W of it and the ramp for the rest, never above his figure; share is then the part of his figure he is held at, and own says what he has played. Pure.
 */
export function holdOf(m, min) {
  if (!m || !(min >= RAMP_FLOOR)) return null;
  const ramp = min * m.share,
    base = { missed: m.missed, k: m.k, share: m.share, from: min, to: ramp };
  if (!m.own) return base;
  const to = Math.min(min, OWN_W * m.own.mean + (1 - OWN_W) * ramp);
  return { ...base, share: to / min, to, own: { mean: m.own.mean, games: m.own.games } };
}

/** His why-line words (G62): "-3.9 on his return ramp (back from N games out, game k: x% of his usual)", the change as printed (to less from, each to a tenth) so his line adds up; with his own games
 *  back read, what he has played in them in place of the share. Pure. */
export const rampWords = (r) =>
  `${(Number(r.to.toFixed(1)) - Number(r.from.toFixed(1))).toFixed(1)} on his return ramp (back from ${r.missed} games out, game ${r.k}: ${
    r.own ? `he has played ${Math.round(r.own.mean)} a game since` : `${Math.round(r.share * 100)}% of his usual`
  })`;
