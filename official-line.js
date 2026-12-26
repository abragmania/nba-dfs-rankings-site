// The pull status's lines on the NBA's official lineups (Adam 9:05 AM 12-07, official lineups at once): which teams' official fives are confirmed or changed and when (Eastern), from the lineup
// read itself (news/lineups/latest.json, key "nba"), so the app (server/pullnow/status.js) and the site (site-src/site-pull.js, from the published read) say the same; plus, on the app only, the
// one-minute read's own state (server/pullnow/official-sync.js state.official): a read that failed or is paused, a write held off, a commit not made. Pure, DOM-free; drawn by pull-now.js.
import { etStamp } from "./board-util.js?v=d31d0f847650";

export const OFFICIAL_SHOWN = 4; // teams named on the line; the rest are counted
export const RUN_FRESH_MS = 10 * 60_000; // the read's own words are shown while this recent (the read stops at each tip)
const clock = (ms) => etStamp(ms)?.replace(/^[^,]+, [^,]+, /, "") ?? null;

/** Each team's official five as the line names it: [{ team, word ("confirmed" | "changed"), atMs }], newest first. A changed five is one written again after it was first seen confirmed. Pure. */
export function officialFives(latest) {
  const out = [];
  for (const [team, b] of Object.entries(latest?.teams ?? {})) {
    const o = b?.nba;
    if (o?.state !== "ok" || o.confirmed !== true) continue;
    const conf = Date.parse(o.confirmed_at ?? ""),
      changed = Date.parse(o.changed_at ?? "");
    const word = Number.isFinite(changed) && Number.isFinite(conf) && changed > conf ? "changed" : "confirmed",
      atMs = word === "changed" ? changed : conf;
    out.push({ team, word, atMs: Number.isFinite(atMs) ? atMs : null });
  }
  return out.sort((a, b) => (b.atMs ?? -Infinity) - (a.atMs ?? -Infinity) || a.team.localeCompare(b.team));
}

/**
 * { line, problem, note } for the status panel: line "NBA official five: MIN confirmed 6:31 PM ET, DEN changed 6:44 PM ET (+2 more)" or null with none confirmed; problem: the read's failure, pause,
 * held write or commit not made (app only, while recent), or null; note: what the read could not use (G62), or null. run: state.official, or null (the site). Pure.
 */
export function officialLine(latest, { run = null, nowMs = Date.now(), slate = null } = {}) {
  const fives = officialFives(latest);
  const named = fives
    .slice(0, OFFICIAL_SHOWN)
    .map((f) => `${f.team} ${f.word} ${f.atMs === null ? "at a time not saved" : clock(f.atMs)}`);
  const line = named.length
    ? `NBA official five: ${named.join(", ")}${fives.length > OFFICIAL_SHOWN ? ` (+${fives.length - OFFICIAL_SHOWN} more)` : ""}`
    : null;
  const recent =
    run &&
    Number.isFinite(run.atMs) &&
    nowMs - run.atMs <= RUN_FRESH_MS &&
    (!slate || !run.slate || run.slate === slate);
  const problem = recent
    ? [run.problem, run.held, run.commit && /^not committed|not pushed/.test(run.commit) ? run.commit : null]
        .filter(Boolean)
        .map((t) => `NBA official lineups: ${t}`)
        .join("; ") || null
    : null;
  const saved = officialNotes(sourceParts(latest?.sources?.nba)); // the site (no run) and an old run: the counts the last write saved, so app and site say the same (G62; code review 12-07)
  const note = recent && run.note ? run.note : saved;
  return { line, problem, note: note ? `NBA official lineups: ${note}` : null };
}

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/**
 * What the official read could not use, counted and named (G62), or null: missing (why each team is not usable), unmatched ("MIN: name" in a five, not on the slate), unmatchedInactive, skipped (parts of
 * the file not read: an unknown lineup word, so the team is not taken as confirmed; an unknown game status; a side with no players; a nameless player), started (teams in their window whose game the file
 * calls started or final). One copy: the app's read (official-sync.js readNotes) and the saved source entry (sourceParts). Pure.
 */
export function officialNotes({
  missing = [],
  unmatched = [],
  unmatchedInactive = [],
  skipped = [],
  started = [],
} = {}) {
  const list = (xs, n) => `${xs.slice(0, n).join("; ")}${xs.length > n ? "; …" : ""}`,
    parts = [];
  if (missing.length) parts.push(`${many(missing.length, "team", "teams")} not usable (${list(missing, 3)})`);
  if (started.length)
    parts.push(
      `${many(started.length, "team", "teams")} not used: the file calls the game started or final (${started.join(", ")})`,
    );
  if (skipped.length) parts.push(`${many(skipped.length, "part", "parts")} of the file not used (${list(skipped, 3)})`);
  if (unmatched.length)
    parts.push(
      `${many(unmatched.length, "man", "men")} in a five not matched to a slate player (${list(unmatched, 4)})`,
    );
  if (unmatchedInactive.length)
    parts.push(`${many(unmatchedInactive.length, "inactive man", "inactive men")} not on the slate`);
  return parts.length ? parts.join("; ") : null;
}

/** officialNotes' parts from latest.json's sources.nba (tools/lineups_nba_read.mjs officialSource), each list checked at the boundary. Pure. */
export function sourceParts(src) {
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  return {
    missing: arr(src?.missing),
    unmatched: arr(src?.unmatched),
    unmatchedInactive: arr(src?.unmatched_inactive),
    skipped: arr(src?.skipped),
    started: arr(src?.started),
  };
}
