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

/** The team's games in the boxes given, oldest first: [{ date, played: Map id -> true, listed: Map id -> "inactive" | "dnp" }]. A team-game with no minutes played is skipped. Pure. */
export function teamSchedule(boxes, team) {
  const out = [];
  for (const b of boxes ?? [])
    for (const t of b?.teams ?? []) {
      if (t?.code !== team) continue;
      const players = t.players ?? [],
        played = new Set(players.filter((p) => p?.bbr_id && !p.did_not_play && p.seconds > 0).map((p) => p.bbr_id));
      if (!played.size) continue;
      const listed = new Map(players.filter((p) => p?.bbr_id && !played.has(p.bbr_id)).map((p) => [p.bbr_id, "dnp"]));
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
      missed = b - a;
    if (missed < minGap) continue;
    const gap = games.slice(a, b),
      listed = gap.filter((g) => g.listed.has(id)).length,
      dnp = gap.filter((g) => g.listed.get(id) === "dnp").length;
    if (dnp * 2 > missed || (lead && listed * 2 < missed)) return null; // his latest run is no injury absence (or he was not on the team yet)
    const k = idx.filter((i) => i >= b).length + 1;
    return k <= K_MAX ? { missed, k } : null;
  }
  return null;
}

/** The team's ramp input for the predictor's (predictor-inputs.js), as plain JSON: { table, scale, floor, men: [[id, { missed, k }]] } (only the men in a ramp); null with the setting off. Pure. */
export function rampInput({
  mode,
  boxes,
  team,
  ids,
  table = RAMP_TABLE,
  scale = 1,
  minGap = MIN_GAP,
  floor = RAMP_FLOOR,
}) {
  if (mode !== "on") return null;
  const games = teamSchedule(boxes, team);
  const men = (ids ?? [])
    .filter(Boolean)
    .map((id) => [id, returnOf(games, id, minGap)])
    .filter(([, r]) => r);
  return { table: table.map((r) => ({ ...r })), scale, floor, men };
}

/** The input read back for projectTeam: { table, scale, floor, men: Map id -> { missed, k, share } } (only men with a share under 1), or null (off, none given or bad). Pure. */
export function rampOf(input) {
  if (!input || !Array.isArray(input.men) || !Array.isArray(input.table)) return null;
  const table = input.table.filter((r) => r && isNum(r.from) && isNum(r.start) && isNum(r.climb)),
    scale = isNum(input.scale) ? input.scale : 1,
    floor = isNum(input.floor) ? input.floor : RAMP_FLOOR;
  const men = new Map();
  for (const [id, r] of input.men) {
    if (!id || !r || !isNum(r.missed) || !isNum(r.k)) continue;
    const share = rampShare(r.missed, r.k, table, scale);
    if (share < 1 - 1e-9) men.set(id, { missed: r.missed, k: r.k, share });
  }
  return { table, scale, floor, men };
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
    if (m && r.slot !== "out" && r.min > 0 && r.min >= (ramp.floor ?? 0))
      held.set(r.bbr_id, { missed: m.missed, k: m.k, share: m.share, from: r.min, to: r.min * m.share });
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

/** His why-line words (G62): "-3.9 on his return ramp (back from N games out, game k: x% of his usual)", the change as printed (to less from, each to a tenth) so his line adds up. Pure. */
export const rampWords = (r) =>
  `${(Number(r.to.toFixed(1)) - Number(r.from.toFixed(1))).toFixed(1)} on his return ramp (back from ${r.missed} games out, game ${r.k}: ${Math.round(r.share * 100)}% of his usual)`;
