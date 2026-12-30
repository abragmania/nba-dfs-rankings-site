// The pull dropdown's sources: one line per source Adam would name, current or behind, with its own Refresh button. The same rows tell the app which source to read by itself (server/pullnow/source-refresh.js),
// so what the panel calls behind and what the app reads are one answer. Pure, DOM-free; drawn by pull-now.js, on the public site without the buttons (its only read is its own Pull now).
import { esc } from "./board-util.js?v=c461315c98b6";
import { busyOf } from "./pull-now.js?v=c461315c98b6";
import { FRESH_WINDOW_MS, FRESH_AMBER_MS, goodPull, headerTime, needsSignIn, twogunMiss } from "./pull-now-fresh.js?v=c461315c98b6";

/** id: what POST /api/pull-now/source takes. feeds: the source's own ids in the status's `feeds` (feedsOf). stamp: the status row that carries the time of its last check. */
export const SOURCES = Object.freeze([
  { id: "twogun", name: "TwoGun", feeds: ["twogun"], stamp: "Newest saved pull" },
  { id: "nba", name: "NBA injury report", feeds: ["nba_report"], stamp: "NBA report checked" },
  { id: "lineups", name: "Lineup pages", feeds: [], stamp: null },
  { id: "bbm", name: "Basketball Monster", feeds: ["bbm"], stamp: "Basketball Monster checked" },
  { id: "lines", name: "Game lines", feeds: ["espn_lines", "espn_injuries"], stamp: null }, // ESPN's lines and injuries are one read
]);
export const LINEUPS_DOWN_MS = 30 * 60_000; // the lineup pages unread this long are said; a single failed look is not

const newest = (...ms) => {
  const known = ms.filter(Number.isFinite);
  return known.length ? Math.max(...known) : null;
};

/** A failed read's reason in a few plain words; the whole of it is the line's hover. Pure. */
export function shortWhy(why) {
  const t = String(why ?? "");
  if (/^(a pull|another check) is (still )?running/.test(t)) return t;
  if (/\b(403|429)\b|paused/i.test(t)) return "the site refused";
  if (/no answer|not answer|timed? ?out|within \d+/i.test(t)) return "no answer";
  if (/\b5\d\d\b/.test(t)) return "the site has an error";
  return "could not be read";
}

/** When the source was last read well and what is on the board stands on it: the newest of the pull's, the light check's, the lineup check's and its own Refresh's. Pure. */
function lastReadMs({ id, feeds, stamp }, st) {
  const last = st.last ?? null,
    mine = (st.feeds ?? []).filter((f) => feeds.includes(f.id)),
    times = mine.map((f) => f.okMs),
    feedMs = times.length && times.every(Number.isFinite) ? Math.min(...times) : null, // two feeds, one line: as old as the older
    stampMs = stamp ? (st.sources ?? []).find((r) => r?.label === stamp)?.atMs : null,
    pulled = goodPull(last) && last.only !== "twogun" && !last.trouble?.includes("news") ? last.atMs : null;
  return newest(
    feedMs,
    stampMs,
    st.seen?.[id],
    st.refresh?.[id]?.okMs,
    id === "twogun" && goodPull(last) && last.only !== "twogun" ? last.atMs : null,
    id === "lineups" ? st.lineupReadMs : null,
    id === "lineups" ? pulled : null,
  );
}

/** The newest failed read that nothing good has followed: { ms, why }, or null. Pure. */
function lastFail({ id, feeds }, st, okMs, nowMs) {
  const last = st.last ?? null,
    mine = st.refresh?.[id],
    found = (st.feeds ?? [])
      .filter((f) => feeds.includes(f.id) && f.fails >= 1)
      .map((f) => ({ ms: f.failMs, why: null }));
  if (Number.isFinite(mine?.failMs)) found.push({ ms: mine.failMs, why: mine.why ?? null });
  if (id === "twogun" && twogunMiss(st).failed) found.push({ ms: last.atMs, why: last.why ?? null });
  if (id === "lineups") {
    const down = (st.light?.down ?? []).find((d) => d?.source === "lineups");
    if (down && nowMs - down.sinceMs >= LINEUPS_DOWN_MS) found.push({ ms: st.light.atMs, why: null });
  }
  return (
    found
      .filter((f) => Number.isFinite(f.ms) && (okMs === null || f.ms > okMs))
      .sort((a, b) => b.ms - a.ms || Number(Boolean(b.why)) - Number(Boolean(a.why)))[0] ?? null
  );
}

/** Whether a pull that broke altogether left the board as it was, with no later look that read TwoGun. Pure. */
const pullBroke = (st) =>
  st.last?.result === "failed" &&
  !st.last.only &&
  !st.last.refused &&
  !(st.light && !st.light.site && st.light.atMs > st.last.atMs);

/** Whether a source that has not failed is behind, by the limits the board already had: the age limit from 2 hours before the first tip, TwoGun's by its own board alone. Pure. */
function isBehind({ id }, s, okMs, nowMs) {
  const st = s.status;
  if (id === "twogun") {
    const moved = !st.light?.site && (st.light?.changes ?? []).some((c) => c?.source === "twogun");
    return moved || pullBroke(st);
  }
  const old = okMs === null || nowMs - okMs >= FRESH_AMBER_MS;
  if (id === "nba" && st.reportOld && old) return true;
  return old && Number.isFinite(s.firstTipMs) && nowMs >= s.firstTipMs - FRESH_WINDOW_MS;
}

/**
 * The rows: [{ id, name, state, text, why, auto, by }]. state: "current" | "behind" | "reading" | "failed" | "signin" | "none" (no time to give). why: the whole reason of a failure, for the hover.
 * auto: the app may read it by itself now, never one that waits on his sign-in or a board TwoGun has up that a pull refused. by: "pull" when only the full pull brings it in. A source the public site
 * has no time for is left out there. s: the Pull now module's state ({ status, nowMs, firstTipMs, allStarted, asked, site }). Pure.
 */
export function sourceRows(s) {
  const st = s.status;
  if (!st) return [];
  const nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(),
    busy = busyOf(s).busy,
    out = [];
  for (const src of SOURCES) {
    const { id, name } = src,
      mine = st.refresh?.[id] ?? {},
      okMs = lastReadMs(src, st),
      time = okMs === null ? null : headerTime(okMs, nowMs),
      using = time ? `, using ${time}` : "";
    const row = (state, text, { why = null, auto = false } = {}) =>
      out.push({ id, name, state, text, why, auto, by: mine.by ?? "pull" });
    if (mine.waiting) {
      row("reading", mine.waiting);
      continue;
    }
    if (mine.reading || s.asked?.[id]) {
      row("reading", "reading");
      continue;
    }
    if (s.allStarted) {
      if (id === "twogun" && st.slateFromSalary) {
        // the saved pull's time is the salary file's, not a read of TwoGun
        row("none", st.last?.result === "no_board" ? "no board up" : "not read for this slate");
        continue;
      }
      if (time) row("current", time);
      continue;
    }
    const fail = lastFail(src, st, okMs, nowMs),
      behind = isBehind(src, s, okMs, nowMs),
      miss = id === "twogun" ? twogunMiss(st) : {},
      noBoard = id === "twogun" && !behind && (st.slateFromSalary || st.last?.result === "no_board");
    if (id === "twogun" && needsSignIn(st)) row("signin", `needs a new sign-in${using}`, { why: fail?.why });
    else if (miss.refused) row("failed", `new board not taken${using}`, { why: st.last.why ?? null });
    else if (busy && (fail || behind)) row("reading", "reading");
    else if (fail) row("failed", `${shortWhy(fail.why)}${using}`, { why: fail.why, auto: !noBoard });
    else if (noBoard) row("none", "no board up");
    else if (behind) row("behind", time ? `behind, ${time}` : "behind, not read yet", { auto: true });
    else if (time) row("current", time);
    else if (!s.site) row("none", "not read yet");
  }
  return out;
}

/** A source still failing this long after its last good read is one the app could not bring in by itself (a working value: the app's own reads come every 3 to 15 minutes). */
export const STUCK_MS = 20 * 60_000;
/**
 * The names of the sources Adam needs and the app could not bring in by itself, for the header's red tag (Adam 1:24 PM 12-30): the app's own read failed too and the last good one is STUCK_MS old, or
 * TwoGun has a board up that the pull did not take. TwoGun at any hour, the others from 2 hours before the first tip, when a missed one costs him; none once every game has started, and none while a
 * read is under way. Pure.
 */
export function stuckSources(s) {
  const st = s.status;
  if (!st || s.allStarted || busyOf(s).busy) return [];
  const nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(),
    near = Number.isFinite(s.firstTipMs) && nowMs >= s.firstTipMs - FRESH_WINDOW_MS,
    failed = new Set(
      sourceRows(s)
        .filter((r) => r.state === "failed")
        .map((r) => r.id),
    );
  return SOURCES.filter((src) => {
    if (
      src.id === "bbm" ||
      (src.id === "twogun" && st.slateFromSalary) ||
      !failed.has(src.id) ||
      (src.id !== "twogun" && !near)
    )
      return false; // Monster only repeats what the NBA report and the lineup pages say
    const okMs = lastReadMs(src, st);
    return (src.id === "twogun" && twogunMiss(st).refused) || (okMs !== null && nowMs - okMs >= STUCK_MS);
  }).map((src) => src.name);
}

/** What a Refresh does, for its hover. Pure. */
const refreshTitle = (r) =>
  r.state === "reading"
    ? "It is being read now"
    : r.by === "read"
      ? `Reads ${r.id === "nba" ? "the NBA injury report" : "the lineup pages and Basketball Monster"} now`
      : `Runs the full pull, which is what brings ${r.name} in now`;

/** The panel's block, "" with no row. A button is drawn only where the status offers a read of one source (`refresh`): never on the public site. Pure. */
export function sourcesHtml(s) {
  const rows = sourceRows(s);
  if (!rows.length) return "";
  const plain = s.site || !s.status.refresh;
  const button = (r) =>
    plain
      ? ""
      : ` <button type="button" class="pnup" data-pn-source="${r.id}" aria-label="Refresh ${esc(r.name)}" title="${esc(refreshTitle(r))}"${r.state === "reading" ? " disabled" : ""}>Refresh</button>`;
  return `<div class="pnsrcs${plain ? " pnplain" : ""}">${rows
    .map(
      (r) =>
        `<div class="pnsrcrow ${r.state}"><i></i> <span>${esc(r.name)}</span> <b${r.why ? ` title="${esc(r.why)}"` : ""}>${esc(r.text)}</b>${button(r)}</div>`,
    )
    .join(" ")}</div>`;
}

/** What is not current, one line each, for the Details. Pure. */
export const sourceProblems = (s) =>
  sourceRows(s)
    .filter((r) => ["behind", "failed", "signin"].includes(r.state))
    .map((r) => `${r.name}: ${r.text}${r.why ? ` (${r.why})` : ""}`);
