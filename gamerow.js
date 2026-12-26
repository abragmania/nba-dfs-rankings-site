// The one game-row check, shared by the server (its log cache) and the card (the server's answer), so a row the card
// cannot draw is caught as a reasoned error and never reaches the table; plus the two calendar helpers both sides
// share (month names, season labels), one copy each. Pure; no I/O.
import { isoToEastern, esc } from "./board-util.js?v=6b753c418168";
const ET_DATE = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });

/** A fetch stamp for a footnote: "3:52 PM ET" when it is from today (`today` is "YYYY-MM-DD" Eastern), else "Oct 12, 3:52 PM ET". */
export function fetchedAt(iso, today) {
  const t = isoToEastern(iso);
  if (!t) return null;
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(Date.parse(iso));
  return d === today ? t : `${ET_DATE.format(Date.parse(iso))}, ${t}`;
}
const ET_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** A night's games are all in a log read this long after its date began: the last of them ends by 3 AM Eastern. */
const NIGHT_DONE_MS = 27 * 3600_000;
/** The last day ("YYYY-MM-DD") whose games a log covers: the last night that was over when it was read, or his newest game when that is later (a log read the same night). Null with no read time.
 *  Never his newest game alone: a man who sat out has an old one in a log read today. data: { fetched_at, games (newest first) }. Pure. */
export function logThrough(data) {
  const at = Date.parse(data?.fetched_at ?? "");
  if (!Number.isFinite(at)) return null;
  const over = ET_DAY.format(at - NIGHT_DONE_MS),
    newest = data.games?.[0]?.date ?? "";
  return newest > over ? newest : over;
}
/** Month abbreviations, January first. */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A season end year -> its label: 2027 -> "2026-27". */
export const seasonLabel = (endYear) => `${endYear - 1}-${String(endYear % 100).padStart(2, "0")}`;
const NUMS = ["min", "pts", "reb", "ast", "fg3m", "fg3a", "stl", "blk", "to", "dk"];

/** Why a game row is unusable, or null when it is fine. needTeam: Basketball-Reference rows must carry his team. */
export function gameRowProblem(g, { needTeam = false } = {}) {
  if (!g || typeof g !== "object") return "a game row is not an object";
  if (typeof g.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(g.date))
    return `a game row has no date (${JSON.stringify(g.date)})`;
  for (const k of NUMS) if (typeof g[k] !== "number" || !Number.isFinite(g[k])) return `the ${g.date} game has no ${k}`;
  if (needTeam && (typeof g.team !== "string" || !g.team)) return `the ${g.date} game has no team`;
  return null;
}

/** The first problem among a list of rows, or null. */
export const gamesProblem = (games, opts) => {
  for (const g of games) {
    const why = gameRowProblem(g, opts);
    if (why) return why;
  }
  return null;
};

/** A game-log row's USG% cell from the card's usage state (card-usage.js): the figure for that date (this season's from
 *  our saved box scores, server/usage/box_usage.js), "…" while it loads, or a word with the reason in its hover (never a
 *  zero or a dash). A game left out of season figures (the NBA Cup Final, which ESPN's log lists) keeps its row saying so. */
export function usgCell(date, usage) {
  const wait = '<td class="u" title="Loading usage">…</td>';
  // A missing figure is said in a word, its reason in the hover, never a dash.
  const word = (text, why) => `<td class="u"><span class="miss nb" title="${esc(why)}">${text}</span></td>`;
  const f = logFault(usage);
  if (f?.wait) return wait;
  if (f) return word("none", f.cell);
  const v = usage.data.game_usage.value;
  const left = leftOut(v, date);
  if (left) return word("left out", left.why);
  const g = v.games.find((x) => x.date === date);
  const why = gameFault(g);
  if (why)
    return word(
      why === "noRow" && fromBoxes(v) ? "no box" : "none",
      why === "blank" && g.why ? `no USG% for this game: ${g.why}` : gameWhy(v)[why],
    );
  return `<td class="u">${g.usg.toFixed(1)}</td>`;
}

/** The answer's word for figures worked out from our saved box scores (server/usage/box_usage.js BOX_SOURCE). */
const BOX_SOURCE = "box scores";
const fromBoxes = (v) => v?.source === BOX_SOURCE;
/** The answer's entry for a game left out of season figures on that date, or undefined. */
const leftOut = (v, date) => (Array.isArray(v?.left_out) ? v.left_out.find((x) => x.date === date) : undefined);
// The reasons usgCell (hover title) and usgNote (sentence under the table) share, so the two never disagree.
const gameWhy = (v) =>
  fromBoxes(v)
    ? { noRow: "no box score of this game is saved yet", blank: "this game's box score lacks what USG% needs" }
    : {
        noRow: "Basketball-Reference's game log has no row for this game yet",
        blank: "Basketball-Reference left this game's USG% blank",
      };
/** Why one game has no figure ("noRow" | "blank"), or null when it has one. g is its row in the usage answer, if any. */
const gameFault = (g) => (!g ? "noRow" : Number.isFinite(g.usg) ? null : "blank");
/** Why the whole log has no figures: { wait: true } while loading or polling, { cell, note, paused? } when it is missing
 *  for every game, or null when the log was read (its games may still lack a figure each). paused: the server says
 *  Basketball-Reference has paused this app (game_usage.retry_at), so nothing is retried and the note needs no pointer. */
function logFault(usage) {
  if (!usage || usage.state === "idle" || usage.state === "loading") return { wait: true };
  if (usage.state === "error")
    return {
      cell: `no usage figures: ${usage.message}`,
      note: `the usage figures could not be loaded (${usage.message})`,
    };
  const gu = usage.data.game_usage;
  if (gu.pending) {
    if (!usage.gaveUp) return { wait: true };
    if (usage.pollError)
      return {
        cell: `the last refresh failed (${usage.pollError})`,
        note: `the last refresh failed (${usage.pollError})`,
      };
    return {
      cell: "still loading after several tries; reopen the card",
      note: "Basketball-Reference was still loading after several tries",
    };
  }
  if (gu.error && gu.retry_at) {
    const t = fetchedAt(gu.retry_at, usage.data.today);
    return {
      cell: `no usage figures: ${gu.error}`,
      paused: true,
      note: `Basketball-Reference has paused this app ${t ? `until ${t}` : "for a while"}; close and reopen the card after then`,
    };
  }
  if (gu.error)
    return { cell: `no usage figures: ${gu.error}`, note: `Basketball-Reference could not be read (${gu.error})` };
  return null;
}

/** The plain-English sentence under the game log when USG% is missing for some or all games, or null while it loads or
 *  when every game has a figure. A log-wide fault ends with what happens next: "Trying again…" while a retry is
 *  scheduled (usage.retrying, card-usage.js), a pointer to reopen once retries are used up, nothing for a permanent
 *  error or a pause. A per-game fault has no pointer (a reopen returns the same cached log). Never a zero. */
export function usgNote(games, usage) {
  if (!games?.length) return null;
  const f = logFault(usage);
  if (f?.wait) return null;
  const strip = (s) => s.replace(/[.\s]+$/, "");
  if (f) {
    const tail = f.paused
      ? ""
      : usage.retrying
        ? " Trying again…"
        : usage.retriesOut || usage.gaveUp
          ? " Close and reopen the card to try again."
          : "";
    return `USG% missing for every game: ${strip(f.note)}.${tail}`;
  }
  const gu = usage.data.game_usage;
  const v = gu.value;
  // Box files the server could not read are said here, counted, even when every game shown has its figure (G62).
  const unread =
    Array.isArray(v.unread) && v.unread.length
      ? ` ${v.unread.length} saved box score file${v.unread.length === 1 ? "" : "s"} could not be read (${v.unread[0]}${v.unread.length > 1 ? "; …" : ""}).`
      : "";
  const byDate = new Map(v.games.map((x) => [x.date, x]));
  // A game left out of season figures (the NBA Cup Final) is no missing figure: its cell says why.
  const counted = games.filter((g) => !leftOut(v, g.date));
  const faults = counted.map((g) => gameFault(byDate.get(g.date))).filter(Boolean);
  if (!faults.length) return unread ? unread.trim() : null;
  const noRow = faults.filter((x) => x === "noRow").length,
    blank = faults.length - noRow;
  const one = faults.length === 1;
  let why;
  if (fromBoxes(v)) {
    const through =
      noRow && v.through ? ` (box scores saved through ${ET_DATE.format(Date.parse(`${v.through}T12:00:00Z`))})` : "";
    const say = (n, single, many) => (n ? `${n} game${n === 1 ? ` ${single}` : `s ${many}`}` : "");
    const parts = [
      say(noRow, "has no box score yet", "have no box score yet"),
      say(blank, "has a box score without what usage needs", "have box scores without what usage needs"),
    ].filter(Boolean);
    // the words the cells themselves show (usgCell): "no box" with no box score, "none" with one that lacks what usage needs
    const reads = [noRow ? '"no box"' : "", blank ? '"none"' : ""].filter(Boolean).join(" or ");
    return `${parts.join(" and ")}, so ${faults.length === 1 ? "its" : "their"} USG% reads ${reads}${through}.${unread}`; // names its column: the S column's own note counts that column's games
  } else {
    const read = noRow && v.as_of ? fetchedAt(v.as_of, usage.data.today) : null;
    const seen = read ? ` (log read ${read})` : "";
    const log = "Basketball-Reference's game log";
    why =
      noRow && blank
        ? `${log} has no row yet for ${noRow} and left ${blank} blank${seen}`
        : noRow
          ? `${log} has no row for ${one ? "that game" : "those games"} yet${seen}`
          : `Basketball-Reference left ${one ? "that game's" : "those games'"} USG% blank`;
  }
  return `USG% missing for ${faults.length === counted.length ? "every game" : `${faults.length} of ${counted.length} games`}: ${why}.${unread}`;
}
