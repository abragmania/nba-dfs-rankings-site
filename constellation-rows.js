// The Constellation tab's men (Adam 2:50 PM 12-11): every man who can be played tonight as one row with the figures a cash lineup is judged on, worked out from what the board already holds and
// nothing new: the cash ranks (cash-rank.js, its order and its locks), the games' ESPN lines, the opponent shade (opp-view.js), the START/BENCH chip and injury word (board-marks.js),
// and the teammates Out as the Console's impact tiers read them (console-impact.js: only a MAJOR or KEY man is named, never the bench). Pure: no DOM, no network.
import { outFor, isNum } from "./figures.js?v=dfda510c47f6";
import { effectsOf, oppShown, shade, pctText, stepPcts } from "./opp-view.js?v=dfda510c47f6";
import { outImpact, TIER_WORD } from "./console-impact.js?v=dfda510c47f6";
import { isQD, questionOf, questionNow } from "./cash-rank.js?v=dfda510c47f6";

/** The Out teammates who matter, from the Console's inputs ({ teams: { TEAM: { men: [{ name, out, impact_in }] } } }): { TEAM: [{ name, first, tier, word }] } best first, MAJOR and KEY only. ins: ids playing in the tab's what-if, so not Out on it. Pure. */
export function bigOuts(inputs, ins = new Set()) {
  const out = {};
  for (const [team, t] of Object.entries(inputs?.teams ?? {})) {
    const list = (t.men ?? [])
      .filter((m) => m.out && !ins.has(String(m.id)))
      .map((m) => ({
        name: m.name,
        first: String(m.name ?? "")
          .trim()
          .split(/\s+/)[0],
        impact: outImpact(m.impact_in ?? null),
      }))
      .filter((m) => m.impact.tier <= 2)
      .sort((a, b) => a.impact.tier - b.impact.tier)
      .map((m) => ({ name: m.name, first: m.first, tier: m.impact.tier, word: TIER_WORD[m.impact.tier] }));
    if (list.length) out[team] = list;
  }
  return out;
}

/** The tag for a man, only when a MAJOR or KEY teammate is out: "Cade OUT · MAJOR · +usage" (usage only when our build lifts his usage), "+1 more" past the first. null otherwise. Pure. */
export function outTag(p, outs) {
  const list = (outs?.[p.team] ?? []).filter((m) => m.name !== p.name);
  if (!list.length) return null;
  const u = effectsOf(p)?.usage,
    up = u?.state === "on" && isNum(u.factor) && u.factor > 1;
  return {
    text: `${list[0].first} OUT · ${list[0].word}${up ? " · +usage" : ""}${list.length > 1 ? ` · +${list.length - 1} more` : ""}`,
    tier: list[0].tier,
    usage: up,
  };
}

/** His team's side of the game's line: { total, spread (his team's, signed), text: "ORL -9.5" } with null parts when ESPN and TwoGun have none (shown as missing, never zero: R1). Pure. */
export function lineOf(p, game) {
  const total = isNum(game?.total) ? game.total : null,
    sp = isNum(game?.spread) && game?.favourite ? (game.favourite === p.team ? game.spread : -game.spread) : null;
  return {
    total,
    spread: sp,
    text: sp === null ? null : `${p.team} ${sp > 0 ? "+" : sp < 0 ? "-" : ""}${Math.abs(sp)}`,
  };
}

/** The opponent-defense reading: { cls (opp-view.js shade: green weak, red strong), text, t (the net effect on his DK/min, tenths of a percent), pos (0 strong, 100 weak: the meter's marker), pace (pace's effect in tenths, null with none) }
 *  or null with no DK/min build of ours for him. The same figures and colours as the player card (green = a defense to target). Pure. */
export function defChip(p) {
  const e = effectsOf(p);
  if (!e) return null;
  const s = oppShown(e);
  if (!s.any || s.t === null) return null;
  const cls = shade(s.t),
    pace = stepPcts(p)?.pace ?? null;
  return {
    cls,
    text: `${cls === "ox-n" ? "avg" : s.t > 0 ? "weak" : "strong"} D ${pctText(s.t)}`,
    t: s.t,
    pos: Math.round(50 + 50 * Math.max(-1, Math.min(1, s.t / 50))),
    pace,
  };
}

/**
 * A team's situation tonight for the strip: { big: [{ name, status ("Out", "Doubtful", "Questionable", or the what-if's "If out", "If in"), play, tier (console-impact.js 1 MAJOR, 2 KEY), word, missed (games missed, the Console's count from the boxes: server/boxes/absence.js) }],
 * minor (how many more are hurt, tier 3 or lower), five (the projected five: { row, state ("confirmed" or "expected") }), back (men back from a long absence tonight, read from the return ramp's own words in his
 * why-line: { row, missed, k }), noData (no Console inputs for the team: said, never guessed) }. inputs: the Console's { teams }. Pure.
 * ins: the ids playing in the tab's what-if (status "If in"). players: the board's rows as the tab has them. A big man's play is { id, on } when he is Out on the board with a row and a salary there, or is in
 * the what-if already (on): the strip's If he plays; null for anyone else.
 */
export function teamSituation(team, { inputs, rows, sits = new Set(), ins = new Set(), players = [] }) {
  const men = inputs?.teams?.[team]?.men ?? [];
  const outNow = new Set(
    players
      .filter(
        (p) =>
          p.team === team &&
          p.salary > 0 &&
          p.roster_positions?.length &&
          outFor(p, { engine: true }) &&
          !p.whatif?.out,
      )
      .map((p) => String(p.dk_id)),
  );
  const playOf = (id) => (ins.has(id) ? { id, on: true } : outNow.has(id) ? { id, on: false } : null);
  const hurt = men
    .filter((m) => m.out || isQD(m.status) || sits.has(m.name))
    .map((m) => {
      const imp = outImpact(m.impact_in ?? null);
      return {
        name: m.name,
        status:
          sits.has(m.name) && !m.out
            ? "If out"
            : ins.has(String(m.id))
              ? "If in"
              : m.out
                ? "Out"
                : /^d/i.test(String(m.status).trim())
                  ? "Doubtful"
                  : "Questionable",
        play: playOf(String(m.id)),
        tier: imp.tier,
        word: TIER_WORD[imp.tier],
        missed: isNum(m.absence?.games_missed) ? m.absence.games_missed : null,
      };
    })
    .sort((a, b) => a.tier - b.tier || (a.status === "Out" ? 0 : 1) - (b.status === "Out" ? 0 : 1));
  const mine = rows.filter((r) => r.p.team === team);
  const back = mine
    .map((r) => {
      const w = /back from (\d+) games out, game (\d+)/.exec((r.p.ours?.why ?? []).join(" "));
      return w ? { row: r, missed: Number(w[1]), k: Number(w[2]) } : null;
    })
    .filter(Boolean);
  const five = mine
    .filter((r) => r.p.role_tonight === "starter")
    .sort((a, b) => (b.p.minutes ?? 0) - (a.p.minutes ?? 0))
    .slice(0, 5)
    .map((r) => ({ row: r, state: r.chip?.state === "confirmed" ? "confirmed" : "expected" }));
  const shown = (m) => m.tier <= 2 || m.status === "If out" || m.status === "If in"; // a man of the what-if is always shown: the strip shows the scenario
  return { big: hurt.filter(shown), minor: hurt.filter((m) => !shown(m)).length, five, back, noData: !men.length };
}

/**
 * The men: rows for every board man who is not Out, whose play is known and who has a projection and a salary, in the cash order (the cash ranks'; a man the ranks leave out, the
 * Doubtful and the under-15-minute, after them by projection). deps: { players (the board as it stands), res (cashRanks' answer or null before the first), games, outs (bigOuts), mark(id) (board-marks.js
 * of: { chip, inj }), when(tip), noteOf, settledOf and nowMs (cashRanks' own, so a man's Questionable tag and odds here are the ranks') }. A row's tag is { question, settled } (cash-rank.js
 * questionNow), its q the word of the Q mark. Returns { rows, byId, unlisted: { noFigure, unknown } (counted, G62), locks: [ids] }. Pure.
 */
export function buildRows({
  players,
  res,
  games,
  outs,
  mark = () => null,
  when = (t) => t,
  noteOf = () => null,
  settledOf = () => false,
  nowMs = null,
}) {
  const rank = new Map((res?.rows ?? []).map((r) => [String(r.p.dk_id), r])),
    gameBy = new Map((games ?? []).map((g) => [g.game, g]));
  const rows = [],
    unlisted = { noFigure: 0, unknown: 0 };
  for (const p of players ?? []) {
    if (outFor(p, { engine: true })) continue; // Out men never appear
    if (p.play_unknown === true) {
      unlisted.unknown++;
      continue;
    }
    if (!isNum(p.projection) || !Number.isInteger(p.salary) || !(p.salary > 0) || !p.roster_positions?.length) {
      unlisted.noFigure++;
      continue;
    }
    const id = String(p.dk_id),
      r = rank.get(id) ?? null,
      m = mark(id),
      inj = m?.inj ?? null,
      ln = lineOf(p, gameBy.get(p.game));
    const tag = questionNow(p, inj?.word, { settled: settledOf(id), note: noteOf(id), nowMs }),
      doubtful = isQD(inj?.word) && !questionOf(p, inj.word) ? inj.word : null,
      q = tag.question?.word ?? doubtful;
    const def = defChip(p),
      out = outTag(p, outs);
    const value = isNum(p.value) ? p.value : (p.projection * 1000) / p.salary;
    rows.push({
      id,
      p,
      r,
      rank: r?.rank ?? null,
      lock: Boolean(r?.lock),
      chip: m?.chip ?? null,
      inj,
      q,
      question: tag.question,
      settled: tag.settled,
      mr: p.ours?.mr ?? null,
      def,
      tag: out,
      line: ln,
      time: p.tip ? when(p.tip) : null,
      v: {
        sal: p.salary,
        proj: p.projection,
        val: value,
        min: isNum(p.minutes) ? p.minutes : null,
        cash: isNum(r?.score) ? Math.round(r.score * 1000) / 10 : null, // the share of the near-optimal lineups he is in, in percent
        own: isNum(p.proj_own) ? p.proj_own : null,
        total: ln.total,
        def: def ? def.t : null,
      },
    });
  }
  rows.sort(
    (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || b.p.projection - a.p.projection || (a.id < b.id ? -1 : 1),
  );
  return {
    rows,
    byId: new Map(rows.map((r) => [r.id, r])),
    unlisted,
    locks: rows.filter((r) => r.lock).map((r) => r.id),
  };
}
