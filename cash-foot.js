// The Cash ranks' foot: what a lock and the score are, tonight's counts, and every man not ranked with why. Moved out of cash-cards.js when the cards were rebuilt (12-16). Pure strings, drawn by
// cash-view.js; the record at lock reads sourceLines (server/slate/cash-prelock.js).
import { esc, wholeText } from "./board-util.js?v=1eb5455001cf";
import { isNum } from "./figures.js?v=1eb5455001cf";
import { LOCK_WORDS, MIN_MINUTES, SCORE_WORDS, lockNeed } from "./cash-rank.js?v=1eb5455001cf";
import { floorByGroup } from "./floor.js?v=1eb5455001cf";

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
/** Tonight's lock figures for the foot: how many near-optimal lineups and how many locks, and the men in 90% or more of the lineups who are not locks (Questionable, excluded here, past the cap of 4). Pure. */
export function lockTonight(res) {
  const nr = res.near,
    locks = res.rows.filter((r) => r.lock).length;
  if (!nr || nr.error) return "";
  const why = (r) =>
    r.question
      ? "Questionable"
      : r.excluded
        ? "you excluded him here"
        : `past the ${res.locks?.all?.ids?.length ?? 0} with higher shares`;
  const not = res.rows
    .filter((r) => !r.lock && nr.n > 0 && r.k >= lockNeed(nr.n))
    .map((r) => `${r.p.name} (${why(r)})`);
  return ` Tonight: ${nr.n.toLocaleString("en-US")} near-optimal lineup${nr.n === 1 ? "" : "s"}, ${locks ? `${locks} lock${locks === 1 ? "" : "s"}` : "no locks"}.${not.length ? ` In 90% or more but not a lock: ${not.join(", ")}.` : ""}`;
}

/** The score's line for the foot: what the share is, tonight's bar and count, the cap, and a search that stopped short. Pure. */
export function scoreWords(res, { shareError = null } = {}) {
  const nr = res.near,
    P = (v) => `${+(v * 100).toFixed(2)}%`,
    pct = nr?.pct != null ? P(nr.pct) : "the night's band";
  // the band by slate size (question C-16), said from the answer's own table (lineup/near-optimal.js BANDS: [{ games (at least), pct }] widest last)
  const B = Array.isArray(nr?.bands) ? nr.bands : [],
    rule = B.length
      ? ` (${B.map((b, i) => (i === B.length - 1 ? `${P(b.pct)} on fewer games` : `${P(b.pct)} on ${b.games}${i ? `-${B[i - 1].games - 1}` : " or more"} games`)).join(", ")})`
      : "";
  const base = `${SCORE_WORDS} Near-optimal: every distinct lineup within the night's band of the best lineup's floor${rule}, from the app's Cash optimizer (Questionable men in when their odds of playing are 50% or more, Doubtful men left out), at most ${(nr?.cap ?? 10000).toLocaleString("en-US")} of them. A Questionable man under 50% to play is projected to sit, so he is in no lineup; over it, his odds change neither his score nor his rank.`;
  if (shareError)
    return {
      text: `${base} They could not be worked out (${shareError}), so no man has a score and there are no locks.`,
      bad: true,
    };
  if (!nr) return { text: `${base} Working them out for this board.`, bad: false };
  if (nr.error) return { text: `${base} None could be made: ${nr.error}`, bad: true };
  const tonight = ` Tonight: band ${pct}${Number.isInteger(nr.games) ? ` (${nr.games} game${nr.games === 1 ? "" : "s"})` : ""}, best floor ${pts(nr.best)}, bar ${pts(nr.floor)}, ${nr.n.toLocaleString("en-US")} lineup${nr.n === 1 ? "" : "s"}${nr.capped ? ` (the cap: more reached the bar, the best ${nr.n.toLocaleString("en-US")} kept)` : ""}.`;
  return {
    text: base + tonight + (nr.proven ? "" : " The search stopped at its step limit, so the count may be short."),
    bad: !nr.proven,
  };
}

/** The ranked men whose floor rests on men of their role and minutes alone, their own nights in the role too few or not found (G62). "" with none. Pure. */
export function floorFoot(res) {
  const by = res.rows.filter((r) => floorByGroup(r.p)).map((r) => r.p.name);
  return by.length
    ? `${men(by.length)} with too few nights of ${by.length === 1 ? "his" : "their"} own in tonight's role, floor from men like ${by.length === 1 ? "him" : "them"}: ${by.join(", ")}.`
    : "";
}

/** The foot's lines (G64), closed behind one "Notes" line that counts what went wrong: the lock's definition with tonight's count, the score in one line, the placing, who is left out and why, every man not
 *  ranked, and each read that failed. open: he has it open. Pure. */
export function footHtml(
  res,
  {
    report = null,
    news = null,
    site = false,
    tagLog = null,
    unplaced = 0,
    shareError = null,
    noHead = 0,
    open = false,
  } = {},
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
    `<details class="ck-foot"${open ? " open" : ""}><summary>Notes${wrong ? `<span class="bad"> · ${wrong} ${wrong === 1 ? "problem" : "problems"}</span>` : ""}</summary>${line("", LOCK_WORDS + lockTonight(res))}${line(sc.bad ? "bad" : "", sc.text)}${floorFoot(res) ? line("", floorFoot(res)) : ""}` +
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
