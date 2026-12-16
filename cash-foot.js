// The Cash ranks' foot: what a lock and the score are, tonight's counts, and every man not ranked with why. Moved out of cash-cards.js when the cards were rebuilt (12-16). Pure strings, drawn by
// cash-view.js; the record at lock reads sourceLines (server/slate/cash-prelock.js).
import { esc, wholeText } from "./board-util.js";
import { isNum } from "./figures.js";
import { lockWords, lockRuleOf, MIN_MINUTES, LOCK_GAP, lockNeed } from "./cash-rank.js";
import { SCORE_WORDS } from "./cash-score.js";

const men = (n) => `${n} m${n === 1 ? "an" : "en"}`;
/** The men a foot line counts, each named (G62: every board man is ranked or named with why; 12-07's record only counted them): ": A 14.8, B 14.2", "" with none. Pure. */
const nameList = (list, word) => (list?.length ? `: ${list.map(word).join(", ")}` : "");
// what a source not read costs, said the same way for each: a Questionable man with no Q can also take a lock
const NO_Q = "may show no Q and could be tagged a lock";
/** Where the Questionable and Doubtful words came from, and what could not be read (G62; code review 12-07, R1): lines for the foot and the record at lock. The news gives both words; the NBA
 *  report here gives only its Questionables. report: the slate's nba_report; news: the Player list's news state ({ failed, stale, why, ageMin } or null); site: the public site, which cannot read
 *  the report itself; tagLog: the slate's q_log ({ problem }: why the times men were tagged could not all be read). Pure. */
export function sourceLines(report, news, { site = false, tagLog = null } = {}) {
  const out = [];
  if (tagLog?.problem)
    out.push(
      `When men were tagged Questionable is not all known (the NBA report's change log: ${tagLog.problem}), so some odds of playing are not shown.`,
    );
  if (!report)
    out.push(
      site
        ? `The public site cannot read the NBA injury report, and this slate was published without its Questionables, so a man it has as Questionable ${NO_Q}.`
        : `The NBA injury report's Questionables were not read with this board, so a man it has as Questionable ${NO_Q}.`,
    );
  else if (!report.read)
    out.push(
      `NBA injury report not read (${report.why ?? "no reason given"}), so a man it has as Questionable ${NO_Q}.`,
    );
  else if (report.q_unmatched)
    out.push(
      `${report.q_unmatched} Questionable row${report.q_unmatched === 1 ? "" : "s"} on the NBA injury report match${report.q_unmatched === 1 ? "es" : ""} no man on the board: ${(report.q_unmatched_names ?? []).join(", ")}.`,
    );
  if (news?.failed)
    out.push(
      `Lineup news could not be read (${news.why ?? "no reason given"}), so no man is left out by its Doubtful, and a man it has as Questionable ${NO_Q}.`,
    );
  else if (news?.stale)
    out.push(
      `Lineup news is ${Number.isFinite(news.ageMin) ? `${news.ageMin} minutes` : "too"} old to use, so no man is left out by its Doubtful, and a man it has as Questionable ${NO_Q}.`,
    );
  return out;
}

const pts = (v) => (isNum(v) ? v.toFixed(1) : "—");
/** Tonight's lock figures for the foot: how many near-optimal lineups and how many locks, and the men who meet the lock rule's bar but are not locks (Questionable, a bench man, a minutes limit, past the cap
 *  of 4): under the share's rule the men in 90% or more of the lineups (issue C-6), under the new score's the men with the best score at a position by LOCK_GAP or more (question C-11). Pure. */
export function lockTonight(res) {
  const nr = res.near,
    locks = res.rows.filter((r) => r.lock).length,
    score = (res.locks?.rule ?? lockRuleOf(res.mode)) === "score";
  if (!nr || nr.error) return "";
  const why = (r) =>
    r.question
      ? "Questionable"
      : r.parts.role !== "starter"
        ? "not a starter"
        : r.parts.limit
          ? "minutes limit"
          : r.excluded
            ? "you excluded him here"
            : `past the ${res.locks?.all?.ids?.length ?? 0} with higher ${score ? "scores" : "projections"}`;
  const lead = new Set((res.locks?.all?.leaders ?? []).map((l) => l.id));
  const not = res.rows
    .filter((r) => !r.lock && (score ? lead.has(String(r.p.dk_id)) : nr.n > 0 && r.k >= lockNeed(nr.n)))
    .map((r) => `${r.p.name} (${why(r)})`);
  const bar = score ? `Best new score at a position by ${LOCK_GAP} or more` : "In 90% or more";
  return ` Tonight: ${nr.n} near-optimal lineup${nr.n === 1 ? "" : "s"}, ${locks ? `${locks} lock${locks === 1 ? "" : "s"}` : "no locks"}.${not.length ? ` ${bar} but not a lock: ${not.join(", ")}.` : ""}`;
}

/** The score's line for the foot: what the share is, tonight's bar and count, the cap, and a search that stopped short. Pure. */
export function scoreWords(res, { shareError = null } = {}) {
  const nr = res.near,
    P = (v) => `${+(v * 100).toFixed(2)}%`,
    pct = nr?.pct != null ? P(nr.pct) : "the night's band";
  // Adam 12:21 PM 12-08: the band by slate size, said from the answer's own table (lineup/near-optimal.js BANDS: [{ games (at least), pct }] widest last)
  const B = Array.isArray(nr?.bands) ? nr.bands : [],
    rule = B.length
      ? ` (${B.map((b, i) => (i === B.length - 1 ? `${P(b.pct)} on fewer games` : `${P(b.pct)} on ${b.games}${i ? `-${B[i - 1].games - 1}` : " or more"} games`)).join(", ")})`
      : "";
  const base = `Score: the share of tonight's near-optimal Cash lineups he is in: every distinct lineup within the night's band of the best lineup's projected total${rule}, from the app's Cash optimizer on the board's projections (Questionable men in, Doubtful men left out), at most ${(nr?.cap ?? 1000).toLocaleString("en-US")} of them. A Questionable man's odds of playing are shown only: they never change his score or his rank.`;
  if (shareError)
    return {
      text: `${base} They could not be worked out (${shareError}), so no man has a score and there are no locks.`,
      bad: true,
    };
  if (!nr) return { text: `${base} Working them out for this board.`, bad: false };
  if (nr.error) return { text: `${base} None could be made: ${nr.error}`, bad: true };
  const tonight = ` Tonight: band ${pct}${Number.isInteger(nr.games) ? ` (${nr.games} game${nr.games === 1 ? "" : "s"})` : ""}, best ${pts(nr.best)}, bar ${pts(nr.floor)}, ${nr.n} lineup${nr.n === 1 ? "" : "s"}${nr.capped ? ` (the cap: more reached the bar, the best ${nr.n} kept)` : ""}.`;
  return {
    text: base + tonight + (nr.proven ? "" : " The search stopped at its step limit, so the count may be short."),
    bad: !nr.proven,
  };
}

/** The new score's foot line under its setting (Adam 12-10; ours read, 12-11): which order the cards are in, the score's words, and the men whose new score read his own projection, TwoGun's
 *  (ours missing) or none (G62). "" under "share". Pure. */
export function freshFoot(res) {
  if (!res.mode || res.mode === "share") return "";
  const c = res.scoreRead ?? {},
    other = [
      c.typed ? `${men(c.typed)} read your own projection or minutes` : "",
      c.twogun ? `${men(c.twogun)} with no projection of ours read TwoGun's` : "",
      c.none ? `${men(c.none)} with no projection at all, so no new score` : "",
    ].filter(Boolean);
  return `${res.mode === "new" ? "Ranked by the new score." : "Ranked by the share; the new score is worked beside it (a test setting)."} ${SCORE_WORDS}${other.length ? ` ${other.join("; ")}.` : ""}`;
}

/** The foot's lines (G64), closed behind one "Notes" line that counts what went wrong: the lock's definition with tonight's count, the score in one line, the placing, who is left out and why, every man not
 *  ranked, and each read that failed. open: he has it open. Pure. */
export function footHtml(
  res,
  { report = null, news = null, site = false, tagLog = null, unplaced = 0, shareError = null, noHead = 0, open = false } = {},
) {
  // noHead: ranked men with no NBA id for a headshot (G62)
  const by = (why) => res.left.filter((l) => l.why === why);
  const named = (why, label) =>
    by(why).length
      ? `<div>${esc(label)}: ${by(why)
          .map((l) => `${esc(l.name)} (${esc(l.team)}, ${esc(l.src)})`)
          .join(", ")}</div>`
      : "";
  const line = (cls, t) => `<div${cls ? ` class="${cls}"` : ""}>${esc(t)}</div>`,
    sc = scoreWords(res, { shareError }),
    sources = sourceLines(report, news, { site, tagLog }),
    wrong = sources.length + (sc.bad ? 1 : 0) + (unplaced ? 1 : 0);
  return (
    `<details class="ck-foot"${open ? " open" : ""}><summary>Notes${wrong ? `<span class="bad"> · ${wrong} ${wrong === 1 ? "problem" : "problems"}</span>` : ""}</summary>${line("", lockWords(res.mode) + lockTonight(res))}${line(sc.bad ? "bad" : "", sc.text)}${freshFoot(res) ? line("", freshFoot(res)) : ""}` +
    line(
      "",
      "Each man shows once, at the eligible position where he ranks best; locks are spread across positions as a lineup would use them.",
    ) +
    `${named("Doubtful", "Doubtful, left out")}${named("a figure missing", "Not ranked, a figure missing")}` +
    `${res.under ? line("", `${men(res.under)} projected under ${MIN_MINUTES} minutes not ranked${nameList(res.underMen, (m) => `${m.name} ${wholeText(m.minutes) ?? "—"}`)}.`) : ""}${res.unknownPlay ? line("", `${men(res.unknownPlay)} not ranked: whether they play is not known${res.unknownMen?.length ? ` for ${res.unknownMen.map((m) => `${m.name} (${m.team})`).join(", ")}` : ""}.`) : ""}` +
    `${res.outMen?.length ? line("", `${men(res.outMen.length)} Out, not ranked${nameList(res.outMen, (m) => `${m.name} (${m.team})`)}.`) : ""}${unplaced ? line("bad", `${men(unplaced)} with none of PG, SG, SF, PF or C not shown in a column.`) : ""}${noHead ? line("", `${men(noHead)} ${noHead === 1 ? "has" : "have"} no headshot (no NBA id), logo shown.`) : ""}` +
    `${sources.map((t) => line("bad", t)).join("")}</details>`
  );
}
