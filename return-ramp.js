// The return ramp (Adam 10:00-10:02 PM 12-10): a man back from an injury absence plays below his usual for a few games while he works his minutes back up, so his figure in return game k is
// his usual (the predictor's figure for him without the ramp) times a share that starts by how many games he missed and climbs gently back to 1: share = 1 - (1 - start) x climb^(k - 1).
//  A return: he missed MIN_GAP or more of his team's games in a row (his latest such run) and most of them he was inactive (or off the box), never a coach's did-not-play run; k counts his games
//  since, tonight the next. The run before his first game here counts only when he was on the team's box (inactive or did-not-play) for most of it (a man who joined later is no return).
//  The ramp never raises a man: after the predictor's fit to 240 he is held at his share of his figure and what he gives up goes to his teammates in proportion to theirs, nobody pushed past his
//  cap (minutes-cap.js capOf) unless already there (rampRows; R23); the board's own fit (minutes-plan.js rule 4) holds him there too, and a minutes restriction or his cap override lower than it keeps the lower figure.
//  His why line says "back from N games out, game k: x% of his usual" and the team's notes name him (G62).
// The setting (RETURN_RAMP) is on, since Adam's yes of 9:35 AM 12-11 after he saw the replay. Pure, no file or environment reads (the page loads predictor-core.js, which imports this
// file); the server's reads are server/minutes/ramp-inputs.js. Tests: tests/return_ramp.test.mjs.
import { GAME_MAX } from "./minutes-cap.js";

export const RETURN_RAMP = "on"; // "off" | "on"; on: Adam's yes 9:35 AM 12-11 (question M-17)
export const RAMP_MODES = Object.freeze(["off", "on"]);
export const MIN_GAP = 3; // games missed in a row that make a return: 1 or 2 missed, game 1 back is 97% of his usual (832 returns, 2025-26 and this season), no ramp
export const K_MAX = 10; // past his tenth game back the ramp is over, whatever the share
// Only a man with a real role: his flat figure tonight at least this. Men projected low who come back from a run on the inactive list are mostly two-way and G League men, who played MORE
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
// Two parts, on since Adam's yes of 7:57 PM 12-16 to the table of the men they move (question M-26), each read only while RETURN_RAMP is on.
export const RETURN_RAMP_TRADE = "on"; // "off" | "on"; one absence counted across a trade (tradeAbsences)
export const RETURN_RAMP_OWN = "on"; // "off" | "on"; in games 2 to OWN_K_MAX back he is held at OWN_W x his mean minutes in his games back + the rest x the ramp's figure
// Picked on the earlier half of 2025-26's nights in the real predictor (mean miss of the men held, off / 0.2 / 0.3 / 0.4 / 0.5 / 0.6: 4.777 / 4.579 / 4.522 / 4.510 / 4.540 / 4.598); the later half
// agreed, 4.718 to 4.411. A lower weight for a man who starts tonight and started none of his games back did not clearly win (39 such men, 4.245 off, 4.659 at 0.4, standard error 0.59).
export const OWN_W = 0.4;
export const OWN_K_MAX = 3; // from game 4 back the ramp alone: his own games back made the miss no smaller there (2025-26, 1,451 man-games)
// A did-not-play the day's injury report had as hurt counts as an injury's miss, not the coach's sit (teamSchedule hurtSits). It
// moves men's minutes: 0.16 at most on the ten slates to 12-16, where it put two men on a ramp at 99% and 100% of their usual (Mara, OKC; Flemings, ATL).
export const RETURN_RAMP_HURT = "on"; // "off" | "on"; on: Adam's yes 9:11 AM 12-17
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** His share of his usual in return game k after `missed` games out, or 1 (no ramp: under the table's first row, past K_MAX, or bad input). `scale` stretches every row's starting gap (a replay's
 *  knob; 1 as fitted). Pure. */
export function rampShare(missed, k, table = RAMP_TABLE, scale = 1) {
  if (!isNum(missed) || !isNum(k) || k < 1 || k > K_MAX) return 1;
  const row = [...(table ?? [])].sort((a, b) => b.from - a.from).find((r) => missed >= r.from);
  if (!row) return 1;
  const s = 1 - Math.min(1, Math.max(0, (1 - row.start) * scale)) * row.climb ** (k - 1);
  return Math.min(1, Math.max(0, s));
}

/** The team's games in the boxes given, oldest first: [{ date, played: Map id -> true, listed: Map id -> "inactive" | "dnp" }]. A team-game with no minutes played is skipped. hurtSits: a man the box
 *  writes as a did-not-play whom the day's injury report had hurt (hurtOnReport) is "inactive", an injury's miss like any other, never the coach's call. Pure. */
export function teamSchedule(boxes, team, hurtSits = false) {
  const out = [];
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      if (t?.code !== team) continue;
      const players = t.players ?? [],
        played = new Set(players.filter((p) => p?.bbr_id && !p.did_not_play && p.seconds > 0).map((p) => p.bbr_id));
      if (!played.size) continue;
      const sat = players.filter((p) => p?.bbr_id && !played.has(p.bbr_id)),
        listed = new Map(sat.map((p) => [p.bbr_id, hurtSits && hurtOnReport(p) ? "inactive" : "dnp"]));
      for (const x of t.inactive ?? []) if (x?.bbr_id && !played.has(x.bbr_id)) listed.set(x.bbr_id, "inactive");
      out.push({ date: String(b.date ?? ""), gid: String(b.game_id ?? ""), played, listed });
    }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0));
}

/**
 * One man's return tonight from the team's schedule (teamSchedule's), or null: { missed (games in his latest run of MIN_GAP or more missed), k (tonight's game number back: his games since + 1) }.
 * Null when he has no such run, the run was mostly did-not-play (a coach's call, not an injury), the run before his first game here was mostly off the team's box (he joined later), or k passes
 * K_MAX. Tonight he plays (the caller asks only for healthy men). Pure.
 */
export function returnOf(games, id, minGap = MIN_GAP) {
  const r = returnRun(games, id, minGap);
  return r ? { missed: r.missed, k: r.k } : null;
}

/** returnOf's answer with `at`, the index in games of his first game back (games.length when tonight is it). trade: the games he missed in an absence that began on another team and ended with his
 *  first game here (tradeAbsences), or null; it stands in place of the run before his first game here. Pure. */
function returnRun(games, id, minGap, trade = null) {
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
    if (missed < minGap) continue;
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
 * another team on. It is an absence when minGap or more were missed, more than half of them hurt (awayHurt) and one or more of those on the other team: a man traded healthy has none, and the games
 * neither team's box lists him for are not counted. Pure.
 */
export function tradeAbsences(boxes, team, ids, minGap = MIN_GAP) {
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
    if (gap.length >= minGap && hurt.length * 2 > gap.length && hurt.some((g) => !g.here)) out.set(id, gap.length);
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

/** The team's ramp input for the predictor's (predictor-inputs.js), as plain JSON: { table, scale, floor, men: [[id, { missed, k }]] } (only the men in a ramp); null with the setting off. trade: count
 *  one absence across a trade (tradeAbsences). hurtSits: teamSchedule's. own (null: off): { apps: Map id -> his games this season, w }; the input then carries own: { w }, and each man in games 2 to OWN_K_MAX back his own
 *  (ownBack's). With both off the input is as it was before them. Pure. */
export function rampInput({
  mode,
  boxes,
  team,
  ids,
  table = RAMP_TABLE,
  scale = 1,
  minGap = MIN_GAP,
  floor = RAMP_FLOOR,
  trade = false,
  own = null,
  hurtSits = false,
}) {
  if (mode !== "on") return null;
  const games = teamSchedule(boxes, team, hurtSits),
    traded = trade ? tradeAbsences(boxes, team, ids, minGap) : null;
  const entry = (id) => {
    const r = returnRun(games, id, minGap, traded?.get(id) ?? null);
    if (!r) return null;
    const back = own && r.k >= 2 && r.k <= OWN_K_MAX ? ownBack(own.apps.get(id), team, games[r.at].date) : null;
    return { missed: r.missed, k: r.k, ...(back ? { own: back } : {}) };
  };
  const men = (ids ?? [])
    .filter(Boolean)
    .map((id) => [id, entry(id)])
    .filter(([, r]) => r);
  return {
    table: table.map((r) => ({ ...r })),
    scale,
    floor,
    men,
    ...(own ? { own: { w: own.w } } : {}),
  };
}

/** The input read back for projectTeam: { table, scale, floor, men: Map id -> { missed, k, share } } (only men with a share under 1), or null (off, none given or bad). With his own games back on the
 *  input, such a man carries own: { mean, games, w }. Pure. */
export function rampOf(input) {
  if (!input || !Array.isArray(input.men) || !Array.isArray(input.table)) return null;
  const table = input.table.filter((r) => r && isNum(r.from) && isNum(r.start) && isNum(r.climb)),
    scale = isNum(input.scale) ? input.scale : 1,
    floor = isNum(input.floor) ? input.floor : RAMP_FLOOR;
  const men = new Map(),
    w = isNum(input.own?.w) ? input.own.w : null;
  for (const [id, r] of input.men) {
    if (!id || !r || !isNum(r.missed) || !isNum(r.k)) continue;
    const share = rampShare(r.missed, r.k, table, scale);
    const own = w !== null && isNum(r.own?.mean) ? { own: { ...r.own, w } } : {};
    if (share < 1 - 1e-9) men.set(id, { missed: r.missed, k: r.k, share, ...own });
  }
  return { table, scale, floor, men };
}

/**
 * Where one man on the ramp is held: { missed, k, share, from (his figure), to }. With his games back read (m.own), what he has played in them counts for w of it and the ramp for the rest, never above
 * his figure; share is then the part of his figure he is held at, and own says what he has played ({ mean, games }). Pure.
 */
function holdOf(m, r) {
  const ramp = r.min * m.share,
    base = { missed: m.missed, k: m.k, share: m.share, from: r.min, to: ramp };
  if (!m.own) return base;
  const to = Math.min(r.min, m.own.w * m.own.mean + (1 - m.own.w) * ramp);
  return { ...base, share: to / r.min, to, own: { mean: m.own.mean, games: m.own.games } };
}

/**
 * The ramp on a team's projected rows (predictor-core.js projectTeam's, already fitted to 240): each man in it (ramp: rampOf's) projected at `floor` or more is held at his share of his figure,
 * and what he gives up goes to his teammates who play, in proportion to their figures, each to capFor(id) (his cap, minutes-cap.js capOf, as the predictor's fit has it; a man already above it takes none), the rest, if any, up to `max` the same way.
 * Returns null when nobody is held, else { min: Map id -> minutes, held: Map id -> { missed, k, share, from, to }, gave: Map id -> minutes added }. The team's total is unchanged. Pure.
 */
export function rampRows(rows, ramp, capFor, max = GAME_MAX) {
  const held = new Map();
  for (const r of rows ?? []) {
    const m = ramp?.men?.get(r.bbr_id);
    if (m && r.slot !== "out" && r.min > 0 && r.min >= (ramp.floor ?? 0)) held.set(r.bbr_id, holdOf(m, r));
  }
  if (!held.size) return null;
  const min = new Map(rows.map((r) => [r.bbr_id, r.min])),
    takers = rows.filter((r) => !held.has(r.bbr_id) && r.slot !== "out" && r.min > 0).map((r) => r.bbr_id);
  for (const [id, h] of held) min.set(id, h.to);
  let left = [...held.values()].reduce((s, h) => s + h.from - h.to, 0);
  for (const capAt of [(id) => Math.max(min.get(id), capFor(id)), () => max]) {
    for (let round = 0; round < 20 && left > 1e-9; round++) {
      const room = takers.filter((id) => min.get(id) < capAt(id) - 1e-9),
        w = room.reduce((s, id) => s + min.get(id), 0);
      if (!room.length || !(w > 0)) break;
      let took = 0;
      for (const id of room) {
        const t = Math.min((left * min.get(id)) / w, capAt(id) - min.get(id));
        min.set(id, min.get(id) + t);
        took += t;
      }
      left -= took;
      if (took < 1e-9) break;
    }
  }
  if (left > 1e-9) {
    // nobody could take it: back to the held men, never above their figures
    const lost = [...held.values()].reduce((s, x) => s + x.from - x.to, 0);
    for (const [id, h] of held) {
      h.to = Math.min(h.from, h.to + (left * (h.from - h.to)) / lost);
      min.set(id, h.to);
    }
  }
  const gave = new Map(
    takers.map((id) => [id, min.get(id) - rows.find((r) => r.bbr_id === id).min]).filter(([, v]) => v > 1e-9),
  );
  return { min, held, gave };
}

/** His why-line words (G62): "-3.9 on his return ramp (back from N games out, game k: x% of his usual)", the change as printed (to less from, each to a tenth) so his line adds up; with his own games
 *  back read, what he has played in them in place of the share. Pure. */
export const rampWords = (r) =>
  `${(Number(r.to.toFixed(1)) - Number(r.from.toFixed(1))).toFixed(1)} on his return ramp (back from ${r.missed} games out, game ${r.k}: ${
    r.own ? `he has played ${Math.round(r.own.mean)} a game since` : `${Math.round(r.share * 100)}% of his usual`
  })`;
