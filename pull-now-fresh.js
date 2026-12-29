// The Pull now freshness tag and its words: the age limits, the first tip, the age and pulled words and the freshness verdict, moved out of pull-now.js.
import { esc, tipMs, etStamp } from "./board-util.js?v=9a81e614b40f";
import { etClock, GOOD_RESULT, busyOf, CHECK_READ } from "./pull-now.js?v=9a81e614b40f";

// ---------- the freshness tag: one coloured word for "am I current?" (green / amber / red), beside the Pull now button ----------
export const FRESH_WINDOW_MS = 2 * 3_600_000; // the age limits bite only in the 2 hours before the first tip (and after it)
export const FRESH_AMBER_MS = 30 * 60_000;
export const PRESS_SKEW_MS = 5_000; // how much later than a press a pull's stamp must be to end that press's red (clocks of the browser and of the app or GitHub differ a little)
export const FRESH_RED_MS = 60 * 60_000;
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

/** " · board 11:14 AM ET": the newest saved pull's time (TwoGun's board as last saved) (the status's "Newest saved pull" row), for the phone's collapsed bar in every state but green, whose words already carry a time; "" when none is known. Pure. */
export function pulledWords(st, nowMs = Date.now()) {
  const ms = savedPullMs(st);
  if (!Number.isFinite(ms)) return "";
  const t = nowMs - ms >= 24 * 3_600_000 ? etStamp(ms) : etClock(ms); // keeps its "ET": the phone names the zone like every other time (walk-through 12-14, item 7)
  return t ? ` · board ${t}` : ""; // the newest saved TwoGun board, not the last check: a check that finds the board unchanged saves no new pull
}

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

// ---------- each source on its own: which one is old, or failed at the last pull (Adam 12-21: just show that he needs to pull) ----------
const FEEDS = {
  espn_lines: { group: "Game lines", name: "ESPN's game lines" },
  espn_injuries: { group: "Injuries", name: "ESPN's injuries" },
  nba_report: { group: "Injuries", name: "The NBA injury report" },
  bbm: { group: "Injuries", name: "Basketball Monster's injuries" },
  twogun: { group: "TwoGun", name: "TwoGun's board" },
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
      return { label: FEEDS[f.id].name, text: note ? null : ok, note };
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
    refused = last?.refused === true && last?.result === "failed" && !readSince;
  return {
    failed,
    signIn: looks.some((u) => SIGN_IN.test(u.why ?? "")) || (failed && SIGN_IN.test(last.why ?? "")),
    refused,
  };
}

/**
 * The sources the last pull could not read, each with FEEDS' words, for as long as they fail: a source that is down never turns the button or the header red (Adam 12-27), so it is named with its last
 * good copy instead (unreadNote). A night that stands on his salary file never asks for TwoGun. Pure.
 */
export function unreadFeeds(st) {
  const feeds = st?.feeds ?? [],
    miss = twogunMiss(st),
    tg = feeds.find((f) => f.id === "twogun");
  const out = feeds.filter((f) => f.id !== "twogun" && f.fails >= 1);
  if (miss.failed && !miss.signIn && !miss.refused && !st.slateFromSalary)
    out.push({ id: "twogun", okMs: tg?.okMs ?? null, failMs: st.last.atMs });
  return out.map((f) => ({ ...f, ...FEEDS[f.id] }));
}

/** The sources last read `ms` or longer ago, inside the 2 hours before the first tip, though no later pull failed to read them (one that did is unreadFeeds'); one never read has no age. Pure. */
export function oldFeeds(s, nowMs, ms = FRESH_AMBER_MS) {
  if (!Number.isFinite(s.firstTipMs) || nowMs < s.firstTipMs - FRESH_WINDOW_MS) return [];
  return (s.status?.feeds ?? [])
    .filter((f) => f.id !== "twogun" && !f.fails && Number.isFinite(f.okMs) && nowMs - f.okMs >= ms)
    .map((f) => ({ ...f, ...FEEDS[f.id] }));
}

const groupsOf = (feeds) => [...new Set(feeds.map((f) => f.group))];
const copyOf = (at) => (at ? `${at.replace(/ ET$/, "")} copy` : "no copy yet");
/**
 * What the last pull could not read, in the few words that stand beside its time, so a pull that is good overall never hides an old source: "TwoGun: 11:52 AM copy, new read failed". TwoGun's copy is
 * the saved board by its own time, another source's the last good read. TwoGun first, one source named and the rest counted (the dropdown names each). Null when all were read. Pure.
 */
export function unreadNote(st, nowMs) {
  const miss = twogunMiss(st),
    out = [];
  if (miss.failed || miss.signIn || miss.refused)
    out.push(
      `TwoGun: ${copyOf(boardWords(st, nowMs))}, ${miss.signIn ? "needs a new sign-in" : miss.refused ? "new board not taken" : "new read failed"}`,
    );
  const others = unreadFeeds(st).filter((f) => f.id !== "twogun");
  for (const g of groupsOf(others)) {
    const oldest = others.filter((f) => f.group === g).sort((a, b) => (a.okMs ?? 0) - (b.okMs ?? 0))[0];
    out.push(`${g}: ${copyOf(Number.isFinite(oldest.okMs) ? etClock(oldest.okMs) : null)}, new read failed`);
  }
  return out.length ? `${out[0]}${out.length > 1 ? `, and ${out.length - 1} more not read` : ""}` : null;
}
/** The same in the fewest words, for the desktop header: "TwoGun 11:52 AM copy", "TwoGun needs sign-in +1"; the title and the dropdown keep the full sentence. Null when all were read. Pure. */
export function unreadShort(st, nowMs) {
  const miss = twogunMiss(st),
    out = [];
  if (miss.failed || miss.signIn || miss.refused)
    out.push(miss.signIn ? "TwoGun needs sign-in" : `TwoGun ${copyOf(boardWords(st, nowMs))}`);
  const others = unreadFeeds(st).filter((f) => f.id !== "twogun");
  for (const g of groupsOf(others)) {
    const oldest = others.filter((f) => f.group === g).sort((a, b) => (a.okMs ?? 0) - (b.okMs ?? 0))[0];
    out.push(`${g} ${copyOf(Number.isFinite(oldest.okMs) ? etClock(oldest.okMs) : null)}`);
  }
  return out.length ? `${out[0]}${out.length > 1 ? ` +${out.length - 1}` : ""}` : null;
}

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

/** A header time in Eastern: "10:35 PM" today, "Nov 6, 10:35 PM" from another day, "unknown" with none. Pure. */
function headerTime(ms, nowMs) {
  const full = ms === null ? null : etStamp(ms);
  if (!full) return "unknown";
  const day = (t) => etStamp(t).replace(/, [^,]+$/, "");
  return (day(ms) === day(nowMs) ? etClock(ms) : full.replace(/^[^,]+, /, "")).replace(/ ET$/, "");
}

/** What is wrong, in the header's few words, by freshnessOf's cause; a cause not here says freshnessOf's own words. */
const WRONG = {
  "pull-failed": "Last pull failed",
  "site-key": "Last pull failed",
  "news-failed": "Lineup news not applied",
  "twogun-moved": "TwoGun changed its board",
  "site-lineups": "Board plays an Out man",
};

/**
 * The desktop header's words from freshnessOf's verdict: { parts: [{ say, time? }], note }. Two parts stack (one line where there is room). Calm: the numbers' time and the news time. Red: what is wrong,
 * then the numbers' time. note: a source the last pull could not read, in short. Pure.
 */
export function headerView(s) {
  const f = freshnessOf(s),
    st = s.status ?? null,
    nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(),
    numbers = { say: "Numbers", time: headerTime(numbersMsOf(st), nowMs) },
    news = { say: "News", time: headerTime(newsMsOf(st), nowMs) },
    note = f.note ? unreadShort(st, nowMs) : null;
  const view = (...parts) => ({ parts, note });
  if (f.level === "busy") return view({ say: f.text.replace(/^Pulling/, "Pulling now") });
  if (f.level === "red" || f.level === "amber") {
    const mins = st?.last ? Math.floor((nowMs - st.last.atMs) / 60_000) : 0,
      age = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ""}`;
    const say = f.cause === "board-old" ? `No pull in ${age}` : (WRONG[f.cause] ?? f.text.replace(/, pull now$/, ""));
    return view({ say }, numbers);
  }
  if (!st) return view({ say: f.text });
  if (s.allStarted) return view({ say: "Games started" }, numbers);
  if (!st.last) return view({ say: "No pull yet" }, news);
  return view(numbers, news);
}

/** "Injuries old, pull now", "Game lines, injuries old, pull now". Pure. */
const oldTag = (feeds) => `${groupsOf(feeds).join(", ").replace(", I", ", i")} old, pull now`;

const goodPull = (last) => GOOD_RESULT.has(last?.result) || last?.result === "finished" || last?.only === "twogun";

/**
 * The tag once every game has started: [level, text, cause]. Only the site being behind still counts (the page cut off from the app is said before this is asked); a failed pull, an age and a moved TwoGun board
 * are no news then. The time is the last pull that went well: a failed one's time would read as if it had worked. Pure.
 */
function startedTag(s, last) {
  if (last?.result === "not_published" || (s.lineKind === "saved" && pressFailed(s, last ?? {})))
    return ["red", "Site not updated", "site-behind"];
  const at = etClock(goodPull(last) ? last.atMs : savedPullMs(s.status))?.replace(/ ET$/, "");
  return ["green", `Games started${at ? `, pulled ${at}` : ""}`];
}

/**
 * The freshness tag from the pull status: { level: "green" | "amber" | "red" | "busy" | "unk", text, title, cls, cause }. One short plain status; cause names the line the dropdown says it in (pull-causes.js),
 * absent when nothing is wrong. Red: the page cut off from the app, a pull that failed (not one that missed only TwoGun: last.only), lineup news that did not reach the board, a publish the site did not take, or
 * a last pull over 60 min old inside the 2 hours before the first tip (firstTipMs, null = no age limit). Amber: TwoGun's board changed since the pull, or the published lineup read has men Out the board
 * plays (the site). A source the last pull could not read changes no colour: note carries its words (unreadNote), drawn in amber beside the text. A pull or a source read 30 to 60 min old is green; over 60 min in that window it is red (oldFeeds). "unk": no pull on record, or a cloud run whose result has not been read (its time alone is said). Green otherwise, a night without TwoGun included.
 * s.nowMs is the clock; s.allStarted (allStarted's answer) ends the age and every pull worry: startedTag. Pure.
 */
export function freshnessOf(s) {
  const st = s.status,
    last = st?.last ?? null,
    nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now();
  let note = null;
  const mk = (level, text, cause = null, title = null) => ({
    level,
    text,
    title: [text, note, title].filter(Boolean).join(". "),
    cls: level === "busy" || level === "unk" ? level : level ? `f${level}` : "",
    ...(cause ? { cause } : {}),
    ...(note ? { note } : {}),
  });
  if (!s.running && s.statusErr && (!st || nowMs - st.readAtMs > LOST_MS))
    return mk("red", "Not connected", "page-lost");
  if (busyOf(s).busy) return mk("busy", busyText(s, nowMs));
  if (!st) return { ...mk("unk", "Checking…"), cls: "" };
  if (s.allStarted) return mk(...startedTag(s, last));
  note = unreadNote(st, nowMs);
  if (!last) return pressFailed(s, {}) ? mk("red", "Last pull failed", "pull-failed") : mk("unk", "No pull yet");
  const age = Math.max(0, nowMs - last.atMs),
    when =
      (age >= 24 * 3_600_000 ? etStamp(last.atMs) : etClock(last.atMs))?.replace(/ ET$/, "") ?? "at a time not saved",
    ageTitle = `Last pull ${ageWords(age)}`;
  const tip = Number.isFinite(s.firstTipMs) ? s.firstTipMs : null,
    inWindow = tip !== null && nowMs >= tip - FRESH_WINDOW_MS;
  const good = goodPull(last),
    unreadRun = last.result === "unknown" && last.where === "cloud"; // a cloud run whose answer is not read yet is neither a failure nor a good pull
  if (pressFailed(s, last))
    return mk(
      "red",
      "Last pull failed",
      (s.actions ?? []).some((a) => a?.label === "Replace key") ? "site-key" : "pull-failed",
      ageTitle,
    );
  if (last.result === "not_published") return mk("red", "Site not updated", "site-behind", ageTitle);
  if (!good && !unreadRun) return mk("red", "Last pull failed", "pull-failed", ageTitle);
  if (last.trouble?.includes("news")) return mk("red", "Lineup news not on the board", "news-failed", ageTitle);
  // The age is the last check's (a press that read every source counts, new board or not: rules repo 3:12 PM 12-25), so the words say checked, not pulled
  if (inWindow && age > FRESH_RED_MS) return mk("red", `Checked ${ageWords(age)}`, "board-old"); // the last check's age; the phone adds TwoGun's board time after it (pulledWords), two events named apart (rules repo 9:36 PM 12-25)
  const veryOld = oldFeeds(s, nowMs, FRESH_RED_MS + 1);
  if (veryOld.length) return mk("red", oldTag(veryOld), "source-old", ageTitle);
  const changes = st.light?.changes ?? [];
  if (st.light?.site && changes.length)
    return mk("amber", "The board plays a man who is Out", "site-lineups", changes.map((c) => c.text).join(", "));
  // The other sources' news reaches the board by the lineup check, with no pull; only a moved TwoGun board waits for a press. On a night from his salary file that is the quiet TwoGun line, never a colour.
  if (!st.slateFromSalary && changes.some((c) => c?.source === "twogun"))
    return mk("amber", "TwoGun changed since your pull", "twogun-moved", changes.map((c) => c.text).join(", "));
  // A check, or a source read, 30 to 60 minutes old is not a fault: the amber pill is drawn red (12-14), and red is only a failed check or none for over an hour near tip (rules repo 4:14 PM 12-25).
  // The update cycle reads ESPN about every 40 minutes, so a 30-minute line turned the header red once a cycle (and longer on the site, a publish behind); a source over an hour old is still red above.
  if (unreadFeeds(st).length && !unreadRun) return mk("green", `Checked ${when}`, "source-unread", ageTitle);
  const board = note?.startsWith("TwoGun") ? null : boardWords(st, nowMs); // its time is in the note then
  return unreadRun
    ? mk("unk", `Last pull ${when}`, null, ageTitle)
    : mk("green", `Checked ${when}${board ? ` · board ${board}` : ""}`, null, ageTitle); // "Checked 2:44 PM · board 11:48 AM ET": the check, then TwoGun's own board time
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
