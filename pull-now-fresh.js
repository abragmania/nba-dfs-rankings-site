// The Pull now freshness tag and its words: the age limits, the first tip, the age and pulled words and the freshness verdict, moved out of pull-now.js.
import { esc, tipMs, etStamp } from "./board-util.js?v=3fe2aa63f6dc";
import { stuckSources } from "./pull-sources.js?v=3fe2aa63f6dc";
import { etClock, GOOD_RESULT, busyOf, CHECK_READ } from "./pull-now.js?v=3fe2aa63f6dc";

// ---------- the freshness tag: one coloured word for "am I current?" (green / amber / red), beside the Pull now button ----------
export const FRESH_WINDOW_MS = 2 * 3_600_000; // the age limits bite only in the 2 hours before the first tip (and after it)
export const FRESH_AMBER_MS = 30 * 60_000;
export const PRESS_SKEW_MS = 5_000; // how much later than a press a pull's stamp must be to end that press's red (clocks of the browser and of the app or GitHub differ a little)
export const LOST_MS = 2 * 60_000; // a working value: the status is read every 15 seconds, so this long with only failed reads is a page cut off from the app, not one slow answer

/** The earliest tip among the board's rows as an instant, or null when none can be read (then the age limits do not apply). Pure. */
export function firstTipOf(players, refMs = Date.now()) {
  const t = (players ?? []).map((p) => tipMs(p?.tip, refMs)).filter(Number.isFinite);
  return t.length ? Math.min(...t) : null;
}

/**
 * Whether every game of the slate has started by its listed time, the one copy of that test for all he is told (the badge, the dropdown, the bar over the board, the card, the Console): from then on a pull can
 * change nothing he can act on. One man whose tip cannot be read, or no men, is not started: the last tip is then not known, and a warning too many is safer than one too few. Pure.
 */
export function allStarted(players, nowMs, refMs = nowMs) {
  const tips = (players ?? []).map((p) => tipMs(p?.tip, refMs));
  return tips.length > 0 && tips.every(Number.isFinite) && nowMs >= Math.max(...tips);
}

/** An age as words: "just now", "3 min ago", "1 h 20 min ago". Pure. */
export function ageWords(ms) {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60),
    r = m % 60;
  return `${h} h${r ? ` ${r} min` : ""} ago`;
}

const savedPullMs = (st) => (st?.sources ?? []).find((r) => r?.label === "Newest saved pull")?.atMs;

/** "Pulling, 7 s", from the start of the pull that is running: this page's, this computer's or the cloud job's; "Pulling" when its start is not known. Pure. */
function busyText(s, nowMs) {
  const run = s.status?.running ?? {},
    from = s.running ? s.startedMs : (run.local?.startedMs ?? run.cloudStartedMs);
  return Number.isFinite(from) ? `Pulling, ${Math.max(0, Math.floor((nowMs - from) / 1000))} s` : "Pulling";
}

/**
 * Why this page's own press still counts against the board, or null: a failed or unknown press's red ends only at a later pull that went well, clearly after the press (PRESS_SKEW_MS); a site publish after it
 * ends only the "saved, site not updated" kind. A press that failed on TwoGun alone, one that found a pull already running and an upload's (said under its own button) are no failed pull. Pure.
 */
function pressFailed(s, last) {
  if (s.lineCls !== "bad" || !s.line || s.lineOnly === "twogun" || s.lineKind === "busy" || s.lineFile) return false;
  const later = (ms) => Number.isFinite(s.lineAtMs) && Number.isFinite(ms) && ms > s.lineAtMs + PRESS_SKEW_MS;
  return !(
    (GOOD_RESULT.has(last.result) && later(last.atMs)) ||
    (s.lineKind === "saved" && later(s.status?.publishedMs))
  );
}

// ---------- when each source was last read ----------
const FEEDS = {
  espn_lines: "ESPN's game lines",
  espn_injuries: "ESPN's injuries",
  nba_report: "The NBA injury report",
  bbm: "Basketball Monster's injuries",
  twogun: "TwoGun's board",
};
export const SIGN_IN = /refused the saved sign-in|no TwoGun sign-in is saved|sign-in is now unknown/i;

/**
 * The status's `feeds`: [{ id, okMs, failMs, fails }], okMs its last good read, fails the reads that failed in a row since, failMs the newest of them. reads: publish_facts.mjs public_reads (ESPN's,
 * from the slate's saved files, so the app and the site say the same); cycle: this computer's cycle record (cache/cycle/state.json), given only when that cycle is the newest pull. Pure.
 */
export function feedsOf(reads, cycle = null) {
  const out = Object.entries(reads ?? {}).map(([id, r]) => ({
    id,
    okMs: r?.ok_ms ?? null,
    failMs: r?.failed_ms ?? null,
    fails: r?.fails ?? 0,
  }));
  for (const id of ["nba_report", "bbm", "twogun"]) {
    const s = cycle?.sources?.[id];
    if (s)
      out.push({
        id,
        okMs: Date.parse(s.last_good_at) || null,
        failMs: s.stale ? Date.parse(cycle.last_cycle_at) || null : null,
        fails: s.stale ? (s.fails ?? 0) : 0,
      });
  }
  return out.filter((f) => FEEDS[f.id]);
}

/** The Sources rows for ESPN's two reads: when each was last read, or that it has failed since, however often (the tag asks once only). Pure. */
export const feedRows = (feeds) =>
  feeds
    .filter((f) => f.id.startsWith("espn_"))
    .map((f) => {
      const ok = Number.isFinite(f.okMs) ? etStamp(f.okMs) : null,
        note = f.fails
          ? `could not be read at ${etStamp(f.failMs)}${f.fails > 1 ? `, ${f.fails} pulls in a row` : ""}; ${ok ? `last read ${ok}` : "never read for this slate"}`
          : null;
      return { label: FEEDS[f.id], text: note ? null : ok, note };
    });

/**
 * What the last pull could not do with TwoGun: { failed, signIn, refused } (signIn: only a new sign-in helps, never a pull; refused: TwoGun has a board up that the pull did not take, last.why saying why,
 * whatever else that pull missed). A look after that pull that read TwoGun ends it. Pure.
 */
export function twogunMiss(st) {
  const last = st?.last ?? null,
    light = st?.light ?? null,
    looks = (light?.unknown ?? []).filter((u) => u?.source === "TwoGun board"),
    readSince = light?.atMs > last?.atMs && !light.site && !looks.length,
    failed = (last?.only === "twogun" || last?.result === CHECK_READ) && !readSince, // CHECK_READ: the same, as the check record says it (the site, the other computer)
    refused = last?.refused === true && ["failed", "no_board"].includes(last.result) && !readSince; // no_board: the new day has none, and the night still running has one (core.js refusedWhy)
  return {
    failed,
    signIn: looks.some((u) => SIGN_IN.test(u.why ?? "")) || (failed && SIGN_IN.test(last.why ?? "")),
    refused,
  };
}

/** Whether only a new TwoGun sign-in of his helps: a read was refused for it, or none is saved on this computer (status.js signIn). Pure. */
export const needsSignIn = (st) => twogunMiss(st).signIn || st?.signIn === false;

// ---------- the desktop header's line: when the numbers are from and when the news is from ----------
/** The newest good read among the lineup pages' looks ({ source: { ok_at } }, server/slate/lineup-look.js), or null. Pure. */
export function lookReadMs(look) {
  const at = Object.values(look ?? {})
    .map((v) => Date.parse(v?.ok_at ?? ""))
    .filter(Number.isFinite);
  return at.length ? Math.max(...at) : null;
}

const NEWS_SOURCES = ["NBA injury report", "Basketball Monster news", "Lineup pages"]; // light.js LABELS, TwoGun apart
/** Whether a light check read the lineups or injuries: one of its three news sources with nothing unread; on the site, the published lineup read. Pure. */
function lightReadNews(light) {
  const unread = new Set((light.unknown ?? []).map((u) => u?.source));
  if (light.site) return !unread.size;
  return !unread.has("Light check") && NEWS_SOURCES.some((source) => !unread.has(source));
}

/**
 * The newest moment the lineup and injury news was really read: the lineup check's (status lineupReadMs), the light check's when it read them, the last good pull's when its news reached the board.
 * The NBA's official-five read is left out, so the time may be a little older than the truth, never newer. Null when none is known. Pure.
 */
export function newsMsOf(st) {
  const last = st?.last ?? null,
    light = st?.light ?? null;
  const pullRead =
    last && goodPull(last) && !last.trouble?.includes("news") && !/lineup news was not applied/i.test(last.why ?? "");
  const at = [st?.lineupReadMs, light && lightReadNews(light) ? light.atMs : null, pullRead ? last.atMs : null].filter(
    Number.isFinite,
  );
  return at.length ? Math.max(...at) : null;
}

/** The numbers' time: the last pull that went well, else the newest saved pull. Null when neither is known. Pure. */
export function numbersMsOf(st) {
  const ms = st?.last && goodPull(st.last) ? st.last.atMs : savedPullMs(st);
  return Number.isFinite(ms) ? ms : null;
}

/** A header time in Eastern: "10:35 PM" today or inside 12 hours, "Nov 6, 10:35 PM" from another day, "unknown" with none. Pure. */
export function headerTime(ms, nowMs) {
  const full = ms === null ? null : etStamp(ms);
  if (!full) return "unknown";
  const day = (t) => etStamp(t).replace(/, [^,]+$/, "");
  const lately = nowMs - ms < 12 * 3_600_000; // after midnight last night's time stands alone: with its date it ran under Pull now at 1920
  return (day(ms) === day(nowMs) || lately ? etClock(ms) : full.replace(/^[^,]+, /, "")).replace(/ ET$/, "");
}

/**
 * The desktop header's words from freshnessOf's verdict: { parts: [{ say, time? }] }. Two parts stack (one line where there is room). Calm: the numbers' time and the news time. Red: what is wrong,
 * then the numbers' time. How each source stands is the dropdown's (pull-sources.js). Pure.
 */
export function headerView(s) {
  const f = freshnessOf(s),
    st = s.status ?? null,
    nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(),
    numbers = { say: "Numbers", time: headerTime(numbersMsOf(st), nowMs) },
    news = { say: "News", time: headerTime(newsMsOf(st), nowMs) };
  const view = (...parts) => ({ parts });
  if (f.level === "busy") return view({ say: f.text.replace(/^Pulling/, "Pulling now") });
  if (f.level === "red") return view({ say: f.text }, numbers);
  if (!st) return view({ say: f.text });
  if (s.allStarted) return view({ say: "Games started" }, numbers);
  if (!st.last) return view({ say: "No pull yet" }, news);
  return view(numbers, news);
}

export const goodPull = (last) =>
  GOOD_RESULT.has(last?.result) || last?.result === "finished" || last?.only === "twogun";

/** The clock time of the last pull that went well, else of the newest saved pull; null with neither. Pure. */
const goodTime = (st) => etClock(numbersMsOf(st))?.replace(/ ET$/, "") ?? null;

/**
 * The tag once every game has started: [level, text, cause]. Nothing is red then (the page cut off from the app is said before this is asked): a failed pull, a source behind and a moved TwoGun board are
 * no news. The time is the last pull that went well: a failed one's time would read as if it had worked. Pure.
 */
function startedTag(s, last) {
  const at = goodTime(s.status),
    behind = last?.result === "not_published" || (s.lineKind === "saved" && pressFailed(s, last ?? {}));
  return ["green", `Games started${at ? `, pulled ${at}` : ""}`, behind ? "site-behind" : null];
}

/** The quiet cause a good pull leaves: the site behind, news not applied, the site playing an Out man; null with none. Pure. */
function quietCause(st, last) {
  if (last.result === "not_published") return "site-behind";
  if (last.trouble?.includes("news")) return "news-failed";
  return st.light?.site && st.light.changes?.length ? "site-lineups" : null;
}

/**
 * The freshness tag from the pull status: { level: "green" | "red" | "busy" | "unk", text, title, cls, cause }. One short plain status; cause names the line the dropdown says it in (pull-causes.js),
 * absent when there is none. Red only for what he can act on: the page cut off from the app, a press of his own that failed (this page's, or the app's last run when it was his: last.his) a TwoGun
 * sign-in only he can renew, and a source the app tried and could not bring in by itself (pull-sources.js stuckSources). Everything else keeps the calm colour, for the app sees to it by itself: a source old or behind is its own row in the dropdown (pull-sources.js), and an automatic pull that
 * failed, news not applied, the site behind and the site playing an Out man are quiet lines. "unk": no pull on record, or a cloud run whose result has not been read (its time alone is said).
 * s.nowMs is the clock; s.allStarted (allStarted's answer) ends every worry but the lost page: startedTag. Pure.
 */
export function freshnessOf(s) {
  const st = s.status,
    last = st?.last ?? null,
    nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now();
  const mk = (level, text, cause = null, title = null) => ({
    level,
    text,
    title: [text, title].filter(Boolean).join(". "),
    cls: level === "busy" || level === "unk" ? level : level ? `f${level}` : "",
    ...(cause ? { cause } : {}),
  });
  if (!s.running && s.statusErr && (!st || nowMs - st.readAtMs > LOST_MS))
    return mk("red", "Not connected", "page-lost");
  if (busyOf(s).busy) return mk("busy", busyText(s, nowMs));
  if (!st) return { ...mk("unk", "Checking…"), cls: "" };
  if (s.allStarted) return mk(...startedTag(s, last));
  const age = last ? Math.max(0, nowMs - last.atMs) : null,
    ageTitle = last ? `Last pull ${ageWords(age)}` : null,
    unreadRun = last?.result === "unknown" && last.where === "cloud", // a cloud run whose answer is not read yet is neither a failure nor a good pull
    failed = Boolean(last) && !goodPull(last) && !unreadRun && last.result !== "not_published";
  if (pressFailed(s, last ?? {}) || (failed && last.his)) {
    const key = (s.actions ?? []).some((a) => a?.label === "Replace key");
    return mk("red", "Last pull failed", key ? "site-key" : "pull-failed", ageTitle);
  }
  if (needsSignIn(st)) return mk("red", "TwoGun needs sign-in", "twogun-signin", ageTitle);
  const stuck = stuckSources(s);
  if (stuck.length)
    return mk(
      "red",
      stuck.length > 1 ? `${stuck.length} sources not in` : `${stuck[0]} not in`,
      "source-stuck",
      ageTitle,
    );
  if (!last) return mk("unk", "No pull yet");
  if (failed) {
    const at = goodTime(st);
    return mk("green", at ? `Numbers from ${at}` : "No numbers yet", "auto-failed", ageTitle);
  }
  const when =
    (age >= 24 * 3_600_000 ? etStamp(last.atMs) : etClock(last.atMs))?.replace(/ ET$/, "") ?? "at a time not saved";
  if (unreadRun) return mk("unk", `Last pull ${when}`, null, ageTitle);
  const board = boardWords(st, nowMs);
  return mk("green", `Checked ${when}${board ? ` · board ${board}` : ""}`, quietCause(st, last), ageTitle); // "Checked 2:44 PM · board 11:48 AM ET": the check, then TwoGun's own board time
}

/**
 * TwoGun's own board time as the status's "TwoGun board" row says it, its day left out when it is today's in Eastern time ("11:48 AM ET"; an older board keeps "Thu, Dec 24, ..."),
 * or null when it is not known. Pure.
 */
function boardWords(st, nowMs) {
  const text = (st?.sources ?? []).find((r) => r?.label === "TwoGun board")?.text ?? null;
  if (!text) return null;
  const today = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(nowMs); // "Fri, Dec 25"
  return text.startsWith(`${today}, `) ? text.slice(today.length + 2) : text;
}

/** Escaped text with a leading weekday ("Fri, Nov 6, ...") wrapped so a phone can hide it. Pure. */
export const dayHtml = (text) =>
  esc(text).replace(/\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), )(?=[A-Z][a-z]{2} \d)/g, '<span class="pnwd">$1</span>');

export const AUTO_NOT_RUN = { skipped: "skipped", missed: "missed", interrupted: "interrupted", started: "running" };
