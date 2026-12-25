// The New min column's figures from a fitted model and the board as it stands (board-figure.js has the header: what the column is and what it reads), split from board-figure.js so the public
// site's browser runs the very same code on the board as a visitor has changed it (site-src/static-api.js; the site must do everything the app does, Adam's yes 5:21 PM 12-24). Nothing here reads
// a file: board-figure.js fits the model from the stored boxes, and the site gets the night's fit pack (packOf) baked with the slate and turned back into the same state here (stateOfPack).
import { nameKey } from "../lib/names.js?v=8fec606c0f15";
import { rosterOf, joinMan } from "../boxes/box-names.js?v=8fec606c0f15";
import { spotsOf } from "./features.js?v=8fec606c0f15";
import { teamFigures } from "./team.js?v=8fec606c0f15";

export const NEW_MIN_WORDS = "the separate learned minutes model, view only; nothing uses it";

const NO_SEASON = rosterOf(new Map()); // this model reads this season alone

/**
 * Each man's New min figure from the board's players: Map dk_id -> { new_min, new_min_note }. st: board-figure.js fitted()'s state, or stateOfPack's. A team whose board does not rate its men under
 * our engine has none. Pure but for reading st.
 */
export function newMinutesOf(players, night, st) {
  const out = new Map(),
    byTeam = new Map(),
    roster = rosterOf(st.idx.men, night);
  for (const p of players) {
    if (!byTeam.has(p.team)) byTeam.set(p.team, []);
    byTeam.get(p.team).push(p);
  }
  // each board man to his box-score id by the board's one resolver (box-names.js findBoxMan through joinMan, the Cons column's join), his slate teammates guarding a near name
  const joinOf = (p, men) => {
    const others = new Set(men.filter((q) => q !== p).map((q) => nameKey(q.name ?? "")));
    return joinMan(p, roster, NO_SEASON, others);
  };
  for (const [team, men] of byTeam) {
    const rated = men.filter((p) => p.ours && typeof p.ours.playing === "boolean");
    for (const p of men)
      if (!rated.includes(p))
        out.set(String(p.dk_id), {
          new_min: null,
          new_min_note: "No figure: our minutes engine does not rate him tonight",
        });
    if (!rated.length) continue;
    const asked = rated.map((p) => {
      const j = joinOf(p, men);
      return {
        key: String(p.dk_id),
        bbr: j.id ?? null,
        why: j.why,
        spots: spotsOf(p.positions),
        starter: p.ours.tier === "starter",
        playing: p.ours.playing,
        p,
      };
    });
    const figs = teamFigures({
      team,
      night,
      men: asked,
      idx: st.idx,
      spotOf: st.spotOf,
      fallback: st.fallback,
      model: st.model,
    });
    const words = st.pastNote ? `${NEW_MIN_WORDS}; ${st.pastNote}` : NEW_MIN_WORDS;
    for (const a of asked) {
      const v = figs.get(a.key);
      const note = a.bbr ? words : `${words}. It has him as a man with no games: ${a.why}`;
      out.set(
        a.key,
        typeof v === "number"
          ? { new_min: Math.round(v * 100) / 100, new_min_note: note }
          : { new_min: null, new_min_note: "No figure for him" },
      );
    }
  }
  return out;
}

/** The answer with new_min and new_min_note laid on each man and nothing else changed. of: Map dk_id -> { new_min, new_min_note }; a man it lacks gets null with `missing` as the reason. Pure. */
export function layNewMinutes(data, of, missing = "No figure for him") {
  return {
    ...data,
    players: (data?.players ?? []).map((p) => ({
      ...p,
      ...(of.get(String(p.dk_id)) ?? { new_min: null, new_min_note: `No figure: ${missing}` }),
    })),
  };
}

/** The board's own inputs to the figures, as one text: the same board gives the same text, so a figure already worked is used again (board-figure.js withNewMinutes, the site's hook). Pure. */
export const menSignature = (players) =>
  JSON.stringify((players ?? []).map((p) => [p.dk_id, p.team, p.name, p.positions, p.ours?.playing, p.ours?.tier]));

// ---------- the night's fit pack: what newMinutesOf reads from a fitted state, as plain JSON for the site ----------
export const PACK_FORMAT = 1;

/**
 * The fit pack for `night` from a fitted state (board-figure.js fitted(), which keeps the spot map as spotByBbr): the model, the league starter figure, the past seasons' note, the DraftKings spot
 * of each box-score id, and each man's and each team's games before the night (every read of them stops at the night, so the later games would change nothing). Pure.
 */
export function packOf(st, night) {
  const men = {},
    teams = {};
  for (const [bbr, list] of st.idx.men) {
    const before = list
      .filter((e) => e.date < night)
      .map((e) => [e.date, e.team, e.name, e.status, e.min, e.started ? 1 : 0]);
    if (before.length) men[bbr] = before;
  }
  for (const [team, list] of st.idx.teams)
    teams[team] = list.filter((g) => g.date < night).map((g) => [g.date, g.starters.map((s) => [s.bbr, s.min])]);
  return {
    format: PACK_FORMAT,
    night,
    fallback: st.fallback,
    pastNote: st.pastNote ?? "",
    model: st.model,
    spots: Object.fromEntries(st.spotByBbr ?? []),
    men,
    teams,
  };
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Why a pack cannot be used for `night`, or null when it can: checked whole before any figure reads it, so a damaged pack is refused with its reason rather than giving wrong figures. Pure. */
export function packProblem(pack, night) {
  if (!isObj(pack)) return "the fit pack is not an object";
  if (typeof pack.why === "string") return pack.why; // the bake could make no model for the night, and says why
  if (pack.format !== PACK_FORMAT) return `the fit pack is format ${String(pack.format)}, not ${PACK_FORMAT}`;
  if (pack.night !== night) return `the fit pack is for ${String(pack.night)}, not ${night}`;
  if (!isNum(pack.fallback)) return "the fit pack has no league starter figure";
  if (!isObj(pack.model) || !Array.isArray(pack.model.trees) || !isNum(pack.model.base) || !isNum(pack.model.width))
    return "the fit pack's model is not well formed";
  if (!isObj(pack.spots) || !isObj(pack.men) || !isObj(pack.teams)) return "the fit pack lacks its spots, men or teams";
  for (const [bbr, s] of Object.entries(pack.spots))
    if (!Array.isArray(s) || !s.every(Number.isInteger))
      return `the fit pack's spots of ${bbr.slice(0, 20)} are not well formed`;
  for (const [bbr, list] of Object.entries(pack.men))
    if (
      !Array.isArray(list) ||
      !list.every(
        (e) =>
          Array.isArray(e) &&
          e.length === 6 &&
          isDate(e[0]) &&
          e[0] < night &&
          typeof e[1] === "string" &&
          typeof e[3] === "string" &&
          isNum(e[4]),
      )
    )
      return `the fit pack's games of ${bbr.slice(0, 20)} are not well formed`;
  for (const [team, list] of Object.entries(pack.teams))
    if (
      !Array.isArray(list) ||
      !list.every(
        (g) =>
          Array.isArray(g) &&
          isDate(g[0]) &&
          g[0] < night &&
          Array.isArray(g[1]) &&
          g[1].every((s) => Array.isArray(s) && isNum(s[1])),
      )
    )
      return `the fit pack's games of ${team.slice(0, 8)} are not well formed`;
  return null;
}

/** The state newMinutesOf reads, made again from a pack: { st } or { why } (packProblem's). Pure. */
export function stateOfPack(pack, night) {
  const why = packProblem(pack, night);
  if (why) return { why };
  const men = new Map(),
    teams = new Map(),
    spotByBbr = new Map(Object.entries(pack.spots));
  for (const [bbr, list] of Object.entries(pack.men))
    men.set(
      bbr,
      list.map(([date, team, name, status, min, started]) => ({
        date,
        team,
        name,
        status,
        min,
        started: started === 1,
      })),
    );
  for (const [team, list] of Object.entries(pack.teams))
    teams.set(
      team,
      list.map(([date, starters]) => ({ date, starters: starters.map(([bbr, min]) => ({ bbr, min })) })),
    );
  return {
    st: {
      night,
      idx: { men, teams },
      spotByBbr,
      spotOf: (bbr) => spotByBbr.get(bbr) ?? [],
      fallback: pack.fallback,
      model: pack.model,
      pastNote: typeof pack.pastNote === "string" ? pack.pastNote : "",
    },
  };
}
