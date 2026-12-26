// Board self-check 4 (G65): no man hidden by a lower-ranked source. The source of a man's Out is the ENGINE'S OWN reason (ours.marks.status.text, the words minutes/inputs.js newsOutsOf wrote), never a rebuilt claim.
// A man the board shows Out whose reason is lower-ranked than a source that has him in its five is a failure; a reason naming no known source while any page's five has him is a failure too; an equal-rank
// clash (TwoGun's board Out against a confirmed five) is a named conflict, neither pass nor failure: which source wins is Adam's call, not decided here.
// The ranking is the code's own (server/board/lineup-proposals.js), written once here:
//   Monster news Out (an injury card) 4 > TwoGun's board Out and any CONFIRMED page's five 3 (RotoGrinders' like any other, Adam 7:11 PM 12-23: lineup-proposals.js confirmedVote) > a projected page 2;
//   his odds of playing (a Questionable man projected to sit, minutes/odds-sits.js) 2.5: over a projected five, which keeps a Questionable man by habit, and under a confirmed one, which ends it;
//   within a rank the page order Monster, RotoWire, RotoGrinders breaks the tie (lineup-proposals.js: Monster wins a tie), by 0.1 a place.
// A man Adam marked Out himself passes. A page's five is compared only while that page is fresh, as the engine does (its kept Outs stand in the engine); with no fresh page each Out man is named as not compared.
import { nameKey } from "../lib/names.js?v=9d8387b596a2";
import { SAT_BY_ODDS } from "../../q-odds.js?v=9d8387b596a2";
import {
  LINEUP_KEYS,
  LINEUP_LABEL,
  OFFICIAL_KEY,
  officialConfirmed,
  staleOf,
  withFreshness,
  blockFresh,
} from "../../lineup-proposals.js?v=9d8387b596a2";

export const CHECK = "hidden_by_lower_source";
const RANK_OFFICIAL = 5,
  RANK_NEWS = 4,
  RANK_BOARD = 3,
  RANK_PAGE_CONFIRMED = 3,
  RANK_ODDS = 2.5,
  RANK_PAGE = 2;
const ODDS_KEY = "odds";
const REPORT_KEY = "nba_report"; // the NBA's injury report, never its lineups file (OFFICIAL_KEY)

/** A claim's rank. key: "board" | "monster_news" | a page key; confirmed: the page's own confirmed mark. */
export function rankOf(key, confirmed = false) {
  if (key === OFFICIAL_KEY) return RANK_OFFICIAL; // the NBA's own Confirmed list (its five or its Inactive men) outranks every page and feed (Adam 9:05 AM 12-07)
  if (key === "monster_news" || key === REPORT_KEY) return RANK_NEWS; // the engine keeps the report's Out over any page's five, confirmed or not (minutes/inputs.js reportCalls)
  if (key === "board") return RANK_BOARD;
  if (key === ODDS_KEY) return RANK_ODDS;
  const place = LINEUP_KEYS.indexOf(key);
  return (confirmed ? RANK_PAGE_CONFIRMED : RANK_PAGE) - 0.1 * Math.max(0, place);
}
const labelOf = (c) =>
  c.key === REPORT_KEY
    ? "the NBA injury report"
    : c.key === ODDS_KEY
      ? "his odds of playing"
      : c.key === "board"
        ? "TwoGun's board"
        : c.key === "monster_news"
          ? "Monster news"
          : `${LINEUP_LABEL[c.key] ?? c.key}${c.confirmed ? " (confirmed)" : " (projected)"}`;
const ok = (b) => b?.state === "ok" && Array.isArray(b.men);
const best = (list) => list.reduce((a, b) => (b.rank > a.rank ? b : a));
const claim = (key, confirmed) => ({ key, confirmed, rank: rankOf(key, confirmed) });

/**
 * The pages that list a man in their five, by his DraftKings id when given (the lineup read ties each page man to an id: exact name, then the near-name rule, tools/lineups_read.mjs matchMan),
 * else by name (a page's own Out marks are not read: the engine's reason is the Out source). [claim]
 */
export function fiveClaims(latest, team, name, dkId = null) {
  const k = nameKey(name),
    block = latest.teams?.[team] ?? {},
    out = [];
  const him = (m) => (dkId != null && m.id != null ? String(m.id) === String(dkId) : nameKey(m.name) === k);
  for (const key of LINEUP_KEYS) {
    const b = block[key];
    if (ok(b) && blockFresh(latest, key, b) && b.men.some((m) => m.status !== "Out" && him(m)))
      out.push(claim(key, b.confirmed === true));
  }
  if (officialConfirmed(block)?.men.some(him)) out.push(claim(OFFICIAL_KEY, true)); // the NBA's Confirmed five (no age limit: lineup-proposals.js OFFICIAL_KEY)
  return out;
}

/** The sources an engine reason names: [claim]. "TwoGun" is the board; "Monster news" the injury card; a page by its label (its confirmed mark read from the lineup read). [] when it names none. */
export function sourcesOfReason(text, latest, team) {
  const t = String(text ?? ""),
    out = [];
  if (SAT_BY_ODDS.test(t)) return [claim(ODDS_KEY, false)]; // his injury's words after it name no source
  if (/TwoGun/i.test(t)) out.push(claim("board", false));
  if (/Monster news/.test(t)) out.push(claim("monster_news", false));
  if (/NBA injury report/.test(t)) out.push(claim(REPORT_KEY, false));
  const pages = t.replace(/Monster news/g, "");
  for (const key of LINEUP_KEYS)
    if (new RegExp(`\\b${LINEUP_LABEL[key]}\\b`).test(pages))
      out.push(claim(key, latest?.teams?.[team]?.[key]?.confirmed === true));
  if (new RegExp(`\\b${LINEUP_LABEL[OFFICIAL_KEY]}\\b`).test(pages)) out.push(claim(OFFICIAL_KEY, true)); // an Inactive man on the NBA's official lineup (minutes/inputs.js newsOutsOf's words)
  return out;
}

/** The men the board shows Out: board rows the engine has not playing (his own Out aside) with the engine's reason (TwoGun's Out list is never read, Adam 11-19). [{ name, team, dk_id, reason, listed }] */
function outMen(slate, players) {
  const men = [],
    seen = new Set();
  for (const p of players) {
    if (p.ours?.playing !== false || p.ours?.marks?.status?.by === "you") continue;
    if (p.ours.late_scratch) continue; // scratched after his team's start: its saved fives are from before it, so every one of them still has him
    seen.add(`${p.team}|${nameKey(p.name)}`);
    men.push({
      name: p.name,
      team: p.team,
      dk_id: String(p.dk_id),
      reason: p.ours?.marks?.status?.text ?? (p.ours?.why ?? []).join("; "),
      listed: false,
    });
  }
  return men;
}

/** Returns the failures; adds to `un` (named groups of what could not be compared) and to `conflicts` (equal-rank clashes). */
export function checkHiddenByLowerSource({ slate, players, lineups, nowMs }, un, conflicts = []) {
  const men = outMen(slate, players),
    bad = [];
  if (!men.length) return bad;
  const latest = lineups?.state === "ok" ? withFreshness(lineups.latest, nowMs) : null,
    stale = latest ? staleOf(latest, nowMs) : null; // a source no longer fresh has no five here (Adam 11-13)
  if (!latest || stale) {
    const why = !lineups
      ? "no lineup read was given to the check"
      : stale
        ? `the lineup read is ${stale.ageMin ?? "of unknown"} minutes without a good read from any lineup page, so the engine uses no five from them (their kept Outs it still does)`
        : `the lineup read is ${lineups.state}${lineups.why ? ` (${lineups.why})` : ""}`;
    for (const m of men)
      un.add(
        CHECK,
        `${why}, so a man shown Out cannot be compared with the lineup pages`,
        `${m.name} (${m.team})`,
        1,
        99,
      );
    return bad;
  }
  for (const m of men) {
    const fives = fiveClaims(latest, m.team, m.name, m.dk_id);
    if (!fives.length) continue;
    const outs = sourcesOfReason(m.reason, latest, m.team),
      f = best(fives),
      row = { check: CHECK, dk_id: m.dk_id, name: m.name, team: m.team, shown: "Out", expected: "playing" };
    if (!outs.length) {
      bad.push({
        ...row,
        why: `${m.name} is shown Out with no known source for it (${m.reason || "no reason given"}), but ${labelOf(f)} has him in its five`,
      });
      continue;
    }
    const o = best(outs);
    if (o.rank < f.rank)
      bad.push({
        ...row,
        why: `${m.name} is shown Out because ${outs.map(labelOf).join(" and ")} said so, but ${labelOf(f)}, which ranks higher, has him in its five`,
      });
    else if (o.rank === f.rank)
      conflicts.push({
        ...row,
        shown: "Out",
        expected: "undecided",
        why: `${m.name} is shown Out by ${outs.map(labelOf).join(" and ")}, but ${labelOf(f)} has him in its five; they rank the same, so nothing is decided here`,
      });
  }
  return bad;
}
