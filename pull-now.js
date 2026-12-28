// The Pull now button in the board's header and its one line beside it. The words are pure and tested in node; the app's run (POST /api/pull-now,
// server/pullnow/route.js) and the public site's run (site-src/site-pull.js, through GitHub) both end in pullLine's sentence. After a run that
// brought new numbers, `reload` is the board's own in-page refresh (slate-refresh.js createRefresher().tick): never a page reload, his typed
// numbers, picks, tab, console work and scroll stay. The header is redrawn whole (board.js renderTop), so the button and the line are drawn from
// this module's state each time; the line's box is always there, its width fixed, so nothing moves when its words change.
import { esc, shortTime, twogunStamp, etStamp } from "./board-util.js?v=d329cf547c83";
import { sourcesSection, sectionsHtml, problemsOf, htmlSection } from "./foot-sections.js?v=d329cf547c83";
import { uploadBlockHtml } from "./salary-upload-ui.js?v=d329cf547c83"; // the dropdown's Upload salary file (Adam 1:18 PM 12-04), on the site too (Adam 10:21 AM 12-09)
import { pulledWords, freshnessOf, dayHtml, AUTO_NOT_RUN, SIGN_IN } from "./pull-now-fresh.js?v=d329cf547c83";
import { badgeView } from "./pull-now-badge.js?v=d329cf547c83";
import { shownOf, nextPullWords } from "./pull-causes.js?v=d329cf547c83";
export { badgeView, publishedChanges } from "./pull-now-badge.js?v=d329cf547c83";
export {
  FRESH_WINDOW_MS,
  FRESH_AMBER_MS,
  PRESS_SKEW_MS,
  FRESH_RED_MS,
  firstTipOf,
  allStarted,
  ageWords,
  pulledWords,
  freshnessOf,
} from "./pull-now-fresh.js?v=d329cf547c83";
export { createPullNow } from "./pull-now-run.js?v=d329cf547c83";

/** An open pull panel stays inside the window (walk-through 12-04, item 9): the panel opens leftward from the chip's right edge, so when the header wraps and the Pull now group lands at the left it ran off the left edge. Measured after each draw and moved sideways by the shortfall. Only a real browser measures (a stand-in document has no layout). */
export function keepPanelInWindow(doc, margin = 8) {
  const panel = doc?.querySelector?.(".pnpanel"),
    win = doc?.defaultView;
  if (!panel?.getBoundingClientRect || !win?.innerWidth) return;
  panel.style.transform = "";
  const r = panel.getBoundingClientRect(),
    room = doc.documentElement?.clientWidth || win.innerWidth;
  const dx = r.left < margin ? margin - r.left : r.right > room - margin ? room - margin - r.right : 0;
  if (dx) panel.style.transform = `translateX(${Math.round(dx)}px)`;
}

/** TwoGun's board stamp as the page shows every time: Eastern ("Fri, Nov 6, 2:37 PM CT" -> "3:37 PM ET"). Null when missing. Pure. */
export function boardShort(text, refMs = Date.now()) {
  if (typeof text !== "string" || !text.trim()) return null;
  return shortTime(text.trim(), refMs);
}

/**
 * Words that name a computer's role: the desktop, the laptop, the active machine, a takeover or a stand-down. No line of Pull now's carries them (Adam 2:05 PM 12-25: a press pulls on
 * the computer he is on, and which computer saves to GitHub is the app's own bookkeeping, said in its log). "The other computer" is not among them: a note about his marks and
 * lineups that could not be put in place stays on show.
 */
export const MACHINE_WORDS = /\b(?:desktop|laptop|active[- ]machine|took over|take over|stood down|stand[- ]down)\b/i;

/** What the page says of a job that is off because this computer is not the one that saves to GitHub (the auto-save, the automatic pulls); the reason itself is the log's (Adam 12-25). */
export const OFF_HERE = "off on this computer";

/** Notes split into those Pull now may show and those the log alone keeps (MACHINE_WORDS), each in its order. Pure. */
export function splitShown(notes) {
  const shown = [],
    logged = [];
  for (const n of notes ?? []) (MACHINE_WORDS.test(String(n)) ? logged : shown).push(n);
  return { shown, logged };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const bare = (why) => (typeof why === "string" && why.trim() ? why.trim().replace(/\.+$/, "") : null); // a reason without its own full stop, so the line ends with one
const listed = (a, n = 3) => `${a.slice(0, n).join(", ")}${a.length > n ? ` and ${a.length - n} more` : ""}`;

/** What the saving said, as clauses after the main sentence: not pushed and why, files carried along or left, the publish hook's own words. Pure. */
function savedClauses(saved) {
  if (!saved) return "";
  if (saved.state === "none") return saved.note ? `; ${bare(saved.note)}` : ""; // nothing to commit, but a sync that kept or merged files both sides changed still says so (G62)
  if (saved.state === "waiting") return saved.note ? `; ${bare(saved.note)}` : ""; // not on GitHub yet, and retried until it is: nothing for him to know or do (Adam 12-27)
  if (saved.state === "saving") return "; saving to GitHub now, its outcome in the pull status"; // the board is shown first; the commit and push follow (server/pullnow/press.js; Adam's yes to Q79, 2:13 PM 12-07)
  const out = [];
  if (saved.state === "local") out.push(`saved on this computer, not pushed: ${bare(saved.why)}`);
  if (saved.state === "unknown") out.push(`push outcome unknown: ${bare(saved.why)}`);
  if (saved.carried?.length) out.push(`also committed earlier changes: ${listed(saved.carried)}`);
  if (saved.left?.length) out.push(`left uncommitted: ${listed(saved.left)}`);
  if (saved.missing?.length) out.push(`not found to commit: ${listed(saved.missing)}`);
  if (saved.hook?.length) out.push(`publish hook: ${saved.hook.map(bare).join("; ")}`);
  if (saved.note) out.push(bare(saved.note));
  return out.length ? `; ${out.join("; ")}` : "";
}

/**
 * The one line a finished run shows. r: { state: "pulled" | "unchanged" | "older" | "no_board" | "failed" | "unknown" | "busy" | "missing",
 * at (Eastern clock words of the run's end), board (TwoGun's stamp text), players, minutesMoved, why, saved ({ state: "pushed" | "local" | "none" |
 * "unknown", why, carried, left, missing, hook, note }), others ([{ slate, board }]: another night's new pull), alsoFailed (step names), cut ({ step, capS, notRebuilt }: the run was stopped after its pull finished;
 * notRebuilt: before the slate step finished), sitePublish (why the cycle's publish step warned) }.
 * Minute moves are named only when this pull moved someone; a missing figure is said missing, never a zero. Every time is Eastern. Pure.
 */
export function pullLine(r) {
  const board = boardShort(r?.board);
  const newsWords =
    r?.news?.status === "failed"
      ? ` Lineup news not applied: ${bare(r.news.note) ?? "no reason given"}; the board stays ${r.state === "no_board" ? "as it was" : "on TwoGun's numbers"}.`
      : r?.news?.status === "skipped" && !r.news.locked
        ? ` Lineup news not applied: ${bare(r.news.note) ?? "no reason given"}.`
        : r?.news?.applied?.length
          ? ` Lineup news applied: ${plural(r.news.applied.length, "change", "changes")}.`
          : "";
  const backWords = `${r?.news?.reversed?.length ? ` Put back in, no source has him Out: ${r.news.reversed.join(", ")}.` : ""}${r?.news?.heldBack?.length ? ` Not put back in: ${r.news.heldBack.map((h) => `${h.name} (${bare(h.why)})`).join("; ")}.` : ""}`;
  const cutWords = r?.cut
    ? ` The pull step had finished, but the run was stopped at its ${r.cut.capS ?? 180} s limit${r.cut.step ? ` during the ${r.cut.step} step` : ""}, so ${r.cut.step ? "that step and the ones after it" : "the steps after it"} did not finish${r.cut.notRebuilt ? "; the board was not rebuilt, so its figures are from the earlier build" : ""}.`
    : ""; // server/pullnow/core.js parseCycle: a cut run whose pull had finished (G62)
  const siteWords = r?.sitePublish ? ` Site not updated: ${bare(r.sitePublish)}.` : ""; // the cycle's publish step warned (core.js publishWarning)
  const boxWords = r?.boxesMissed ? ` Box scores: ${bare(r.boxesMissed)}.` : ""; // the pull read last night's games the nightly box task missed (core.js missedBoxesOf; Adam's yes to Q79, 12-07)
  const tail = `${r?.alsoFailed?.length ? ` Also failed: ${r.alsoFailed.join(", ")}.` : ""}${cutWords}${siteWords}${boxWords}${newsWords}${backWords}`;
  const others = r?.others?.length
    ? `; also saved ${r.others.map((o) => `${o.slate}${o.board ? ` (board ${boardShort(o.board)})` : ""}`).join(", ")}`
    : "";
  const saved = savedClauses(r?.saved);
  // TwoGun alone could not be read (core.js onlyMissed): the press is good for the rest, and says which copy of TwoGun's board stands. A board it has up that was not taken is said with its reason.
  if (r?.only === "twogun")
    return `Checked ${r.at ?? "(time missing)"}: the other sources were read. ${r.refused ? "TwoGun's new board was not taken" : "TwoGun was not read"} (${SIGN_IN.test(r.why ?? "") ? "it needs a new sign-in" : (bare(r.why) ?? "no reason was given")})${board ? `; its numbers here are from ${board}` : ""}${others}${saved}.${tail}`;
  switch (r?.state) {
    case "pulled": {
      const players = Number.isInteger(r.players) ? plural(r.players, "player", "players") : "player count missing";
      const moved = Number.isInteger(r.minutesMoved)
        ? r.minutesMoved > 0
          ? `, minutes moved for ${plural(r.minutesMoved, "man", "men")}`
          : ""
        : ", minutes comparison missing";
      return `Pulled ${r.at ?? "(time missing)"} — board ${board ?? "time missing"}, ${players}${moved}${others}${saved}.${tail}`;
    }
    case "unchanged":
      return `Checked ${r.at ?? "(time missing)"}, no new board${board ? ` (TwoGun still ${board})` : ""}${others}${saved}.${tail}`;
    case "older":
      return `Checked ${r.at ?? "(time missing)"}, no new board (TwoGun's ${board ?? ""} board is older than the newest saved pull)${others}${saved}.${tail}`.replace(
        "TwoGun's  board",
        "TwoGun's board",
      );
    case "no_board":
      return `Checked ${r.at ?? "(time missing)"}: TwoGun has no board for today yet${others}${saved}.${tail}`;
    case "busy":
      return `Already pulling${r.why ? ` (${bare(r.why)})` : ""}.`;
    case "missing":
      return `Not pulled: ${bare(r.why) ?? "the TwoGun sign-in is missing on this computer"}.${cutWords}${siteWords}`;
    case "unknown":
      return `Pull outcome unknown: ${bare(r.why) ?? "the run did not report back"}. Check the board's Pulled time.`;
    default:
      return `Pull failed${r?.at ? ` at ${r.at}` : ""}: ${bare(r?.why) ?? "no reason was given"}${others}${saved}.${tail}`;
  }
}

/** The button's own words: idle, or running with the seconds so far. Pure. */
export function buttonText({ running, startedMs, nowMs, label = "Pulling…" }) {
  if (!running) return "Pull now";
  const s = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  return `${label} ${s} s`;
}

// ---------- the pull status: the most recent pull, each source's newest update, and whether a pull is running anywhere ----------
// The raw status both sides produce (the app: server/pullnow/status.js through GET /api/pull-status; the site: site-src/site-pull.js):
// { readAtMs, slate, last: { atMs, where: "desktop" | "laptop" | "cloud" | "this computer" | null, result } | null,
//   running: { local: { startedMs } | null, cloud: "idle" | "running" | "unknown", cloudDetail, cloudWhy, cloudStartedMs },
//   sources: [{ label, text (Eastern words, null when not known), note }] }. A missing figure is shown as missing, never a zero or a blank.
export { etStamp }; // one copy, in board-util.js
/** An instant as an Eastern clock time alone: "2:45 PM ET". Null when it is not a number. Pure. */
export const etClock = (ms) => {
  const t = etStamp(ms);
  return t ? t.replace(/^[^,]+, [^,]+, /, "") : null;
};

export { twogunStamp }; // one copy, in board-util.js (every time shown is Eastern, Adam 2:09 PM 12-06)

/** The instant in a saved file's name ("2026-11-06T144543-0500"). Null when the name has none. Pure. */
export function fileStampMs(name) {
  const m = String(name ?? "").match(/(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})([+-]\d{2})(\d{2})/);
  const ms = m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}${m[5]}:${m[6]}`) : NaN;
  return Number.isNaN(ms) ? null : ms;
}

/** The newest NBA injury report edition in a news timing file (jsonl): { label ("1:30 PM"), publishedMs, seenMs } or null. Pure. */
export function latestEdition(text) {
  let best = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes('"edition"')) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    if (r?.kind !== "edition") continue;
    const published = Date.parse(r.publishedAt),
      seen = Date.parse(r.seenAt);
    const label = String(r.edition ?? "").match(/_(\d{2})_(\d{2})(AM|PM)/);
    if (Number.isNaN(published) || (best && published < best.publishedMs)) continue;
    best = {
      label: label ? `${Number(label[1])}:${label[2]} ${label[3]}` : null,
      publishedMs: published,
      seenMs: Number.isNaN(seen) ? null : seen,
    };
  }
  return best;
}

/** The newest time named by `field` in a jsonl change log's text, or null. Pure. */
export function newestTime(text, field) {
  let best = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes(field)) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    const ms = Date.parse(r?.[field]);
    if (!Number.isNaN(ms) && (best === null || ms > best)) best = ms;
  }
  return best;
}

/** The result of a check that read the other sources but not TwoGun, as the check record and the automatic pulls keep it (route.js saveCheck, auto-pull.js): a good check, TwoGun's part missing. */
export const CHECK_READ = "read";
export const GOOD_RESULT = new Set(["pulled", "unchanged", "older", "no_board", CHECK_READ]);
export const resultWords = (r) =>
  ({
    [CHECK_READ]: "the rest read, TwoGun not",
    pulled: "new board",
    unchanged: "no new board",
    older: "no new board",
    no_board: "no new board",
    failed: "failed",
    missing: "failed",
    not_published: "saved, site not updated",
    finished: "done",
    busy: "unknown",
    unknown: "unknown",
  })[r] ?? "unknown";
/** A last pull's result, CHECK_READ when TwoGun's part alone was missed (last.only). Pure. */
const resultOf = (last) => (last?.only === "twogun" ? CHECK_READ : last?.result);
/** " · automatic" for a pull the app ran by itself (server/pullnow/auto-pull.js), else "". Pure. */
export const autoWords = (last) => (last?.auto ? " · automatic" : "");
// a computer's own label is never shown (Adam 2:05 PM 12-25): a pull made on either computer reads "this computer"
export const whereWords = (w) =>
  w === "cloud"
    ? w
    : w === "app"
      ? "the app" // the app's last press as the site and the other computer read it (data/checks/last-check.json)
      : ["desktop", "laptop", "this computer"].includes(w)
        ? "this computer"
        : "where unknown";

export const STALE_RUN_MS = 60 * 60_000; // a run still open after an hour is not counted: the job's own cap is far shorter
const OPEN_RUN = new Set(["queued", "in_progress", "waiting", "pending", "requested"]);
/**
 * The cloud job's state from its recent runs; each caller (gh on the computer, GitHub's REST on the site) maps its own shape to
 * [{ status, createdMs, startedMs, conclusion, doneMs }] first. { cloud: "idle" | "running" | "unknown", cloudDetail, cloudStartedMs, cloudWhy }.
 * An open run whose time cannot be read counts as running (never idle); one open past STALE_RUN_MS is ignored. Pure.
 */
export function cloudState(runs, nowMs) {
  if (!Array.isArray(runs)) return { cloud: "unknown", cloudWhy: "GitHub gave no run list" };
  const key = (r) => (Number.isFinite(r.createdMs) ? r.createdMs : Infinity);
  const open = runs
    .filter((r) => OPEN_RUN.has(r?.status) && !(Number.isFinite(r.createdMs) && nowMs - r.createdMs >= STALE_RUN_MS))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  if (!open.length) return { cloud: "idle" };
  const r = open[0],
    started = Number.isFinite(r.startedMs) ? r.startedMs : Number.isFinite(r.createdMs) ? r.createdMs : null;
  return { cloud: "running", cloudDetail: r.status === "in_progress" ? "running" : "queued", cloudStartedMs: started };
}

/** The newest completed run of the cloud job, the run input of cloud-run.js cloudEntries: { doneMs, createdMs, conclusion, id (when the run had one) } or null. Callers map their shape first. Pure. */
export function newestDone(runs) {
  const done = (runs ?? [])
    .filter((r) => r?.status === "completed" && Number.isFinite(r.doneMs))
    .sort((a, b) => b.doneMs - a.doneMs)[0];
  return done
    ? {
        doneMs: done.doneMs,
        createdMs: done.createdMs,
        conclusion: done.conclusion ?? null,
        ...(done.id !== undefined && done.id !== null ? { id: done.id } : {}),
      }
    : null; // id: the site reads that run's steps (site-pull.js)
}

/**
 * The per-source rows from what is saved. in: { slateName, slate (slate.json or null), entry (the slate's manifest entry or null), bbm ({ checkedMs, changedMs,
 * changedWhy } or null), nba ({ edition (latestEdition), checkedMs } or null), noNews (why the news is not readable here, or null), refMs }.
 * Each row { label, text, note }: text null when no time is known, with the note saying why. Never a stand-in time. Pure.
 */
export function buildSources({
  slateName = null,
  slate = null,
  entry = null,
  bbm = null,
  nba = null,
  noNews = null,
  refMs = Date.now(),
} = {}) {
  const none = slate ? "unknown (not in the slate file)" : "not pulled yet";
  const row = (label, text, note = null) => ({ label, text: text ?? null, note: text ? note : (note ?? none) });
  const a = slate?.as_of ?? {};
  const hasOwn = Array.isArray(slate?.players) && slate.players.some((p) => typeof p?.proj_own === "number");
  // The ownership has its own saved time only in the board row's stamp; the board's time stands for it only when the slate says ownership came from the board read.
  const ownRaw =
    slate?.as_of_by_source?.twogun_row?.updated ??
    (String(slate?.sources?.proj_own ?? "").startsWith("board_row.json") ? a.board_updated : null);
  const rows = [
    row("TwoGun board", twogunStamp(a.board_updated, refMs)),
    row("TwoGun injuries", twogunStamp(a.injury_report, refMs)),
    row("Projected ownership", hasOwn ? twogunStamp(ownRaw, refMs) : null, null),
    { ...row("Newest saved pull", etStamp(Date.parse(a.pull_started))), atMs: Date.parse(a.pull_started) }, // atMs: the phone's collapsed bar says "pulled 11:14 AM" from it (pulledWords)
  ];
  // Phase 2 (Adam's public-sources order, go 11-30): slate.json's sentence when a part fell back to TwoGun (DraftKings' or ESPN's read not usable), else its note on men on one side only.
  const pub = [slate?.sources?.fallback, slate?.sources?.public_note].find((t) => typeof t === "string" && t);
  // G62: a fallback is a real degradation (text null, note = sentence: amber); public_note is only information, so it is the row's text and counts as read (Adam 2:02 PM 12-08, false "Not read").
  if (pub) rows.push(pub === slate?.sources?.fallback ? row("Public sources", null, pub) : row("Public sources", pub));
  if (slate && !hasOwn) rows[2].note = "not pulled yet (TwoGun has not posted it)";
  else if (hasOwn && !rows[2].text) rows[2].note = "unknown (no time saved for the ownership)";
  const news = (label, text, miss) => row(label, text, text ? null : (noNews ?? miss));
  const ed = nba?.edition;
  rows.push(
    news(
      "Basketball Monster checked",
      bbm?.checkedMs ? etStamp(bbm.checkedMs) : null,
      "unknown (no saved check for this slate)",
    ),
    news(
      "Basketball Monster last change",
      bbm?.changedMs ? etStamp(bbm.changedMs) : null,
      bbm?.changedWhy ?? "unknown (no change log)",
    ),
    news(
      "NBA injury report",
      ed ? `${ed.label ? `${ed.label} edition` : `edition published ${etClock(ed.publishedMs)}`}` : null,
      "unknown (no saved report edition for this slate)",
    ),
    news(
      "NBA report checked",
      nba?.checkedMs ? etStamp(nba.checkedMs) : null,
      "unknown (no saved report check for this slate)",
    ),
  );
  if (entry) {
    const covered = new Set(["TwoGun database row", "projected ownership (database row)"]);
    for (const item of entry.captured ?? [])
      if (!covered.has(item)) rows.push({ label: item, text: "saved", note: null });
    if (Array.isArray(entry.pulls))
      rows.push({ label: "Pulls saved for this slate", text: String(entry.pulls.length), note: null });
    for (const item of entry.missing ?? [])
      rows.push({ label: item, text: null, note: "not pulled yet", group: "later" });
  }
  return rows.map((r) => ({
    label: r.label,
    text: r.text,
    note: r.text ? r.note : (r.note ?? none),
    ...(r.group ? { group: r.group } : {}),
    ...(Number.isFinite(r.atMs) ? { atMs: r.atMs } : {}),
  }));
}

/** Whether a pull is running anywhere we can see, and why, from the module's state. { busy, why }. Pure. */
export function busyOf(s) {
  const why = [],
    st = s.status;
  if (s.running) why.push("a pull you started is running");
  if (st?.running?.local && !s.running)
    why.push(
      `${st.running.local.auto ? `the automatic ${st.running.local.auto.label}` : "a pull"} is running on this computer since ${etClock(st.running.local.startedMs) ?? "an unknown time"}`,
    );
  if (st?.running?.cloud === "running")
    why.push(
      `the cloud job is ${st.running.cloudDetail ?? "running"}${st.running.cloudStartedMs ? ` since ${etClock(st.running.cloudStartedMs)}` : ""}`,
    );
  return { busy: why.length > 0, why: why.join("; ") };
}

/** Whether the public site's button waits: while its own press runs, and while the cloud runs unless its status says a press joins that run (joins: site-pull.js, through the relay). Pure. */
export const siteWaits = (s) => Boolean(s.running) || (busyOf(s).busy && !s.status?.running?.joins);

/**
 * The Pull now button as it stands: { text, title, disabled }. In the app it is never off (Adam 12-27): a press while a pull runs joins it, and a pull in the cloud is no reason to wait. The public
 * site's (s.site) waits as siteWaits says. Pure.
 */
export function buttonView(s) {
  const b = busyOf(s),
    idle = s.siteTitle ?? "Pull TwoGun's board now, rebuild the slate and save it";
  if (s.site) {
    const waits = siteWaits(s);
    return {
      text: s.running ? buttonText(s) : waits ? "Pulling…" : "Pull now",
      title: s.running
        ? "A pull is running"
        : waits
          ? `A pull is running: ${b.why}`
          : b.busy
            ? "A pull is running. Press to get its numbers, or fresh ones after it"
            : idle,
      disabled: waits,
    };
  }
  const here = s.running || Boolean(s.status?.running?.local);
  return {
    text: s.running ? buttonText(s) : here ? "Pulling…" : "Pull now",
    title: here ? "A pull is running. Press to pull again as soon as it ends" : idle,
    disabled: false,
  };
}

/** The last pull in full, for the Details (what Adam sees is freshnessOf's short status): { summary, title, cls }. Pure. */
export function statusView(s) {
  const st = s.status,
    b = busyOf(s);
  const cloudUnknown = st?.running?.cloud === "unknown";
  const tail = cloudUnknown ? " · cloud status unknown" : "";
  const title = [
    b.busy ? `Pulling: ${b.why}` : null,
    cloudUnknown ? `Cloud status unknown: ${st.running.cloudWhy ?? "GitHub could not be read"}` : null,
    st?.last?.why ? `Last pull: ${st.last.why}` : null,
    st?.last?.hook?.length ? `Publish hook: ${st.last.hook.join("; ")}` : null,
  ]
    .filter(Boolean)
    .join(". ");
  if (b.busy) return { summary: `Pulling… (${b.why})`, title, cls: "busy" };
  if (!st)
    return s.statusErr
      ? { summary: `Pull status unknown (${s.statusErr})`, title: s.statusErr, cls: "unk" }
      : { summary: "Checking pull status…", title: "", cls: "" };
  if (!st.last)
    return {
      summary: `Last pull unknown${tail}`,
      title: title || "No pull time is saved on this computer",
      cls: "unk",
    };
  return {
    summary: `Last pull ${etStamp(st.last.atMs) ?? "at an unknown time"} · ${whereWords(st.last.where)}${autoWords(st.last)} · ${resultWords(resultOf(st.last))}${tail}`,
    title,
    cls: s.statusErr || !GOOD_RESULT.has(resultOf(st.last)) ? "unk" : "",
  }; // the dim dot: the read failed, or the last pull failed or its outcome is unknown
}

/** The status panel's Automatic pulls rows (server/pullnow/auto-pull.js state.autoPull): the next one or why none, one waiting on a press, the last one run, and every one tonight that did not run (G62). Pure. */
export function autoPullRows(a, kv) {
  const out = ["<h5>Automatic pulls</h5>"];
  out.push(
    a.next
      ? kv("Next", esc(`${a.next.label}, ${etClock(a.next.atMs) ?? "time unknown"}`))
      : kv("Next", esc(a.why ?? "none tonight"), a.problem ? "pnmiss" : ""),
  );
  if (a.next && a.problem && a.why) out.push(kv("Note", esc(a.why), "pnmiss"));
  const said = (e) => `${e.label}: ${AUTO_NOT_RUN[e.result] ?? resultWords(e.result)}${e.why ? ` (${e.why})` : ""}`;
  if (a.waiting)
    out.push(kv("Waiting", esc(`${a.waiting}: Pull now is running; it runs when that ends, inside its window`)));
  if (a.last) out.push(kv("Last", esc(said(a.last)), GOOD_RESULT.has(a.last.result) ? "" : "pnmiss"));
  const notRun = (a.notRun ?? []).filter((e) => e !== a.last && e?.label !== a.last?.label); // G62: every automatic pull tonight that did not run, with why
  if (notRun.length)
    out.push(kv(`Not run (${(a.notRun ?? []).length})`, notRun.map((e) => esc(said(e))).join("<br>"), "pnmiss"));
  return out;
}

/** Every dropdown section from the module's state: Sources first (the status read's per-source rows, plus the page's own Lock, Projection and Numbers), then what the page handed in (setFoot). Pure. */
export const footSectionsOf = (s) =>
  [sourcesSection(s.status?.sources, s.footExtra ?? []), ...(s.foot ?? [])].filter(Boolean);

/**
 * Everything flagged, in each source's own words, for the block that opens the Details: what the sections tagged as a problem at their source (foot-sections.js problemsOf), then the freshness tag's words when
 * it is red or amber, then the inputs past their window. Which of it Adam sees, and in what words, is pull-causes.js's alone. Pure.
 * The tag is asked as if games were still to start: the Details keep the raw line of a failed or old pull all night, for the lead.
 */
export function problemListOf(s) {
  const out = problemsOf(footSectionsOf(s)),
    f = freshnessOf({ ...s, allStarted: false });
  if (f.level === "red" || f.level === "amber") out.push(f.text);
  if (f.note) out.push(f.note); // a source the last pull could not read
  out.push(...(s.status?.staleInputs ?? []).filter((t) => typeof t === "string" && t)); // inputs past their refresh window (slate/input-ages.js; Adam 8:12 PM 12-14)
  return out;
}
/** The flagged block's html: a green "No problems" line, or a red block with one sentence per problem. pending: no check of the inputs' ages has ended since the app started, so "No problems" is not said yet. */
export const problemsHtml = (list, pending = false) =>
  list.length
    ? `<div class="pnprob bad" role="alert">${list.map((t) => `<div>${esc(t)}</div>`).join("")}</div>`
    : pending
      ? '<div class="pnprob">Still checking how old the inputs are</div>'
      : '<div class="pnprob ok">✓ No problems</div>';

const kv = (k, v, cls = "") =>
  `<div class="pnrow"><span>${esc(k)}</span><b${cls ? ` class="${cls}"` : ""}>${v}</b></div>`;

/**
 * The open panel: the status line (drawn on the phone, whose panel covers the one in the header), one sentence for each cause on the short list (pull-causes.js), the next automatic pull, the press's own
 * buttons, the salary upload, and one closed line that holds everything else. Pure.
 */
function panelHtml(s) {
  const open = (s.secOpen ?? []).includes("details"),
    f = freshnessOf(s);
  const out = [
    '<button type="button" class="pnx" data-pn-toggle aria-label="Close"></button>', // shown on the phone only, its words drawn by phone.css, so the panel's own text stays what it says
    `<div class="pnnow ${f.cls}"><i class="pndot"></i><span>${dayHtml(f.text)}${noteHtml(f)}</span></div>`,
    ...shownOf(s).map(
      (c) => `<div class="pnsay ${c.tone}"${c.tone === "bad" ? ' role="alert"' : ""}>${esc(c.text)}</div>`,
    ),
    s.status?.autoPull ? kv("Next automatic pull", esc(nextPullWords(s.status.autoPull))) : "", // the site has none: its pulls are the desktop app's
    s.actions?.length
      ? `<div class="pnacts">${s.actions.map((a, i) => `<button type="button" class="pnact" data-pn-action="${i}">${esc(a.label)}</button>`).join("")}</div>`
      : "", // the site's, on its key
    uploadBlockHtml(s.upload, { app: s.app, pulling: Boolean(s.site && s.running) }), // his DraftKings salary file (salary-upload-ui.js): the app takes it while a pull runs and builds it after; the site, through its runner, waits; it never waits on the status read
    `<button type="button" class="pndet" data-pn-sec="details" aria-expanded="${open}">Details for the lead</button>`,
    open ? `<div class="pndetb">${detailsHtml(s)}</div>` : "",
  ];
  return `<div class="pnpanel" role="region" aria-label="Pull status">${out.join("")}</div>`;
}

/** The Details: every raw line and time the app has on its pulls and sources, for the lead. What is flagged comes first, then the pulls, then one section each. Pure. */
function detailsHtml(s) {
  const st = s.status,
    out = [];
  if (!st)
    return kv("Status", esc(s.statusErr ? `not read (${s.statusErr})` : "checking…"), s.statusErr ? "pnmiss" : "");
  const run = st.running ?? {};
  const more = [];
  out.push(
    problemsHtml(problemListOf(s), st.inputsPending === true),
    `<div class="pnread">${dayHtml(statusView(s).summary)}</div>`,
    "<h5>Most recent pull</h5>",
  );
  out.push(
    st.last
      ? kv("When", dayHtml(etStamp(st.last.atMs) ?? "unknown")) +
          kv("Result", esc(resultWords(resultOf(st.last)))) +
          (st.last.why ? kv("Note", esc(st.last.why), "pnmiss") : "") +
          (st.last.hook?.length ? kv("Publish hook", esc(st.last.hook.join("; "))) : "")
      : kv("When", "unknown", "pnmiss"),
  );
  if (Number.isFinite(st.unsavedMs))
    // a save to GitHub is nobody's to act on while it retries: one plain line, and only once it has failed for an hour (Adam 12-27)
    out.push(
      `<div class="pnread">Not saved to GitHub since ${dayHtml(etStamp(st.unsavedMs) ?? "an unknown time")}; the app keeps trying.</div>`,
    );
  if (st.last)
    more.push(
      htmlSection(
        "pull",
        "Last pull details",
        [
          kv("Where", esc(whereWords(st.last.where))),
          ...(st.last.auto ? [kv("Started by", esc(`the app itself: ${st.last.auto.label ?? "automatic pull"}`))] : []),
        ],
        false,
        whereWords(st.last.where),
      ),
    );
  if (st.official) {
    // the NBA's official fives, confirmed or changed, and the one-minute read's own trouble (official-line.js; Adam 9:05 AM 12-07); the read's notes stay in the hover (G64)
    const o = st.official;
    more.push(
      htmlSection(
        "official",
        "NBA official lineups",
        [
          o.line ? `<div class="pnread"${o.note ? ` title="${esc(o.note)}"` : ""}>${esc(o.line)}</div>` : "",
          o.problem ? `<div class="pnread pnmiss">${esc(o.problem)}</div>` : "",
          !o.line && !o.problem && o.note ? `<div class="pnread">${esc(o.note)}</div>` : "",
        ].filter(Boolean),
        Boolean(o.problem),
      ),
    );
  }
  if (st.syncNotes?.length) {
    // files both computers changed, resolved when GitHub's data came down (Pull now's, the lineup check's and sync_down's): whose copy stayed and where the other is kept; newest first
    // one line, the newest sync only (Adam 4:57 PM 12-01: the file-by-file log was unreadable; rule R17); the files are the row's hover. A bring-down that did not happen stays in the folded section, red (G62).
    // a line about which computer is the active one stays in the app's file and log, never on the page (splitShown; Adam 12-25)
    const lines = splitShown(st.syncNotes[0].lines).shown,
      e = { ...st.syncNotes[0], lines },
      miss = e.lines.filter((l) => /not brought down|refus/i.test(l)),
      files = e.lines.length - miss.length;
    more.push(
      htmlSection(
        "sync",
        "Last sync details",
        [
          `<div class="pnrow" title="${esc(e.lines.join("\n"))}"><span>${dayHtml(etStamp(e.atMs) ?? "unknown")}</span><b>${esc(files ? `${files} file${files === 1 ? "" : "s"} matched with the cloud` : "nothing to match")}</b></div>`,
          ...miss.map((l) => `<div class="pnread pnmiss">${esc(l)}</div>`),
        ],
        miss.length > 0,
        miss.length
          ? `${miss.length} not brought down`
          : files
            ? `${files} file${files === 1 ? "" : "s"} matched with the cloud`
            : "nothing to match",
      ),
    );
  }
  out.push("<h5>Running now</h5>");
  out.push(
    kv(
      "This computer",
      run.local
        ? esc(`yes, since ${etClock(run.local.startedMs)}`)
        : s.running
          ? "yes, started here"
          : st.saving
            ? esc(`no; saving the last pull to GitHub since ${etClock(st.saving.startedMs) ?? "an unknown time"}`)
            : "no",
    ),
  ); // st.saving: the commit tail after the board was shown (server/pullnow/press.js)
  out.push(
    kv(
      "Cloud job",
      run.cloud === "running"
        ? esc(`${run.cloudDetail ?? "running"}${run.cloudStartedMs ? `, started ${etClock(run.cloudStartedMs)}` : ""}`)
        : run.cloud === "idle"
          ? "no"
          : esc(`unknown (${run.cloudWhy ?? "GitHub could not be read"})`),
      run.cloud === "unknown" ? "pnmiss" : "",
    ),
  );
  if (st.light) {
    const lrows = [kv("Checked", dayHtml(etStamp(st.light.atMs) ?? "unknown"))];
    if (st.light.changes?.length)
      lrows.push(kv("Changed since the pull", esc(st.light.changes.map((c) => c.text).join(", "))));
    for (const u of st.light.unknown ?? []) lrows.push(kv(u.source, esc(`not read (${u.why})`), "pnmiss"));
    for (const n of st.light.notes ?? []) lrows.push(kv(n.source, esc(n.text))); // read but left off the badge, counted with why (G62)
    if (st.light.note) lrows.push(`<div class="pnread">${esc(st.light.note)}</div>`);
    more.push(
      htmlSection(
        "light",
        "Light check",
        lrows,
        (st.light.unknown ?? []).length > 0,
        `checked ${etClock(st.light.atMs) ?? "at an unknown time"}${(st.light.unknown ?? []).length ? ` · ${(st.light.unknown ?? []).length} not read` : ""}`,
      ),
    );
  }
  if (st.autoPull) {
    const ap = autoPullRows(st.autoPull, kv),
      shown = st.autoPull.next && st.autoPull.problem && st.autoPull.why ? 3 : 2; // heading, Next, and its Note when the next one has a problem
    out.push(...ap.slice(0, shown));
    more.push(htmlSection("autopull", "Automatic pulls, the rest", ap.slice(shown)));
  }
  // the stand-down of a computer that is not the active one (status activeRefusal) and its takeovers (status takeover) are the log's alone: no line here names a computer (Adam 2:05 PM 12-25)
  more.push(
    htmlSection(
      "autosave",
      "Board inputs save",
      st.autosave?.line ? [`<div class="pnread">${esc(st.autosave.line)}</div>`] : [],
    ),
  ); // the auto-save of his board inputs: the last save or why it is off (server/pullnow/autosave-core.js autosaveLine; Adam 5:36 PM 12-03, G62)
  more.push(
    htmlSection(
      "salary",
      "Last salary file's save",
      st.upload?.line
        ? [`<div class="pnread">${esc(`${st.upload.line} (${etClock(st.upload.atMs) ?? "at an unknown time"})`)}</div>`]
        : [],
    ),
  ); // whether his uploaded file reached GitHub: the upload's own answer no longer waits for it (server/slate/salary-upload.js)
  more.push(
    htmlSection(
      "press",
      "This page's last press",
      s.line ? [`<div class="pnlast">${esc(s.line)}</div>`] : [],
      s.lineCls === "bad",
      s.lineCls === "bad" ? "failed" : "1 line",
    ),
  );
  // the "Status read <time>" line is gone (Adam 12-14): the pull's When and the pill already say how old the status is; only a failed read is kept, folded (G62)
  more.push(
    htmlSection(
      "read",
      "Status read",
      s.statusErr
        ? [
            `<div class="pnread pnmiss">${esc(`The latest status read failed (${s.statusErr}), so this is the earlier one, read ${etClock(st.readAtMs) ?? "at an unknown time"}`)}</div>`,
          ]
        : [],
      true,
      "the latest read failed",
    ),
  );
  out.push(sectionsHtml([...footSectionsOf(s), ...more.filter(Boolean)], s.secOpen, dayHtml)); // Sources, Board checks, Box scores, Site build, Notes and the blocks folded above: one line each until tapped (Adam 12-01, 12-14)
  return out.join("");
}

/** The header's dot: red only for a red line on the short list (pull-causes.js), green otherwise. Pure. */
function dotHtml(s) {
  const n = shownOf(s).filter((c) => c.tone === "bad").length;
  const title = n
    ? `${n} problem${n === 1 ? "" : "s"}: open to read`
    : s.status?.inputsPending
      ? "Still checking how old the inputs are"
      : "No problems";
  return `<i class="pnwarn ${n ? "bad" : "ok"}" title="${title}"></i>`;
}

/** What the last pull could not read, beside its time and in amber whatever the pill's own colour (its amber class is drawn red): "TwoGun: 11:52 AM copy, new read failed"; "" with nothing missed. Pure. */
const noteHtml = (f) =>
  f.note ? ` <span class="pnsrc" style="display:block;font-size:0.88em;color:var(--am)">${dayHtml(f.note)}</span>` : "";

/** The status summary line and, when open, its panel. Always drawn (its box is reserved), so a header redraw keeps it. Pure. */
export function statHtml(s) {
  const f = freshnessOf(s),
    v = { summary: f.text, title: f.title, cls: f.cls },
    at = f.level === "green" ? "" : pulledWords(s.status, s.nowMs || Date.now()); // at: shown on the phone only (phone.css .pnat)
  return `<span id="pullNowStat" class="pnstat${v.cls ? ` ${v.cls}` : ""}"><button type="button" class="pnsum" data-pn-toggle aria-expanded="${s.open ? "true" : "false"}"${v.title ? ` title="${esc(v.title)}"` : ""}><i class="pndot"></i><span class="pnsumtext">${dayHtml(v.summary)}${noteHtml(f)}${at ? `<span class="pnat">${esc(at)}</span>` : ""}</span>${dotHtml(s)}<span class="pncaret"></span></button>${s.open ? panelHtml(s) : ""}</span>`;
}

/** The Pull now button's extra class from the tag: " fa" (amber outline) or " fr" (red outline), else "". Pure. */
const btnTone = (s) => {
  const l = freshnessOf(s).level;
  return l === "amber" ? " fa" : l === "red" ? " fr" : "";
};

/** The button and its status and line for the header, from the module's state, so a header redraw keeps all three. Pure. */
export function pullNowHtml(s) {
  const b = buttonView(s);
  return `<span class="pngroup"><button id="pullNowBtn" class="lsw pullnow${btnTone(s)}" title="${esc(b.title)}"${b.disabled ? " disabled" : ""}>${esc(b.text)}</button><span class="pnbox">${statHtml(s)}${lineHtml(s)}</span></span>`;
}

/** Which published read a light answer is from: the slate and the read's time. Pure. */
export const lightKey = (s) => `${s.status?.slate ?? ""}|${s.status?.light?.atMs ?? ""}`;

/** The line's box alone: always present, empty until a run ends; the site's key controls sit at its end. The light check's badge takes the same place, so nothing else moves, except that a failed press keeps its words and the badge is hidden while a pull runs. Pure. */
export function lineHtml(s) {
  const actions = (s.actions ?? [])
    .map((a, i) => `<button type="button" class="pnact" data-pn-action="${i}">${esc(a.label)}</button>`)
    .join("");
  const badge =
    s.running || s.allStarted || s.lineCls === "bad" || (s.heldLight != null && s.heldLight === lightKey(s))
      ? null
      : badgeView(s.status?.light); // heldLight: the site's press keeps its result line until the next slate or publish; with every game started nothing asks for a pull
  if (badge)
    return `<span id="pullNowLine" class="pnline pnhasbadge" role="status" aria-live="polite"><button type="button" id="pullNowBadge" class="pnbadge" title="${esc(badge.title)}"${buttonView(s).disabled ? " disabled" : ""}>${esc(badge.text)}</button>${actions}</span>`;
  return `<span id="pullNowLine" class="pnline${s.lineCls ? ` ${s.lineCls}` : ""}" role="status" aria-live="polite"${s.line ? ` title="${esc(s.line)}"` : ""}><span class="pntext">${esc(s.line ?? "")}</span>${actions}</span>`;
}

/**
 * Whether the page looks for new numbers at once after a press: after every one that was not a failure, as the slate is also built again from newer game lines or injuries when TwoGun's board stands
 * unchanged, and after a failed one whose news moved a number. The look itself draws only what moved. Pure.
 */
export const shouldReload = (r) => lineTone(r) === "" || Boolean(r?.news?.applied?.length || r?.news?.reversed?.length);
/** The status with a press's own entry (the site's run result `last`, site-pull.js pressLast) as its last pull until a status read has one as new (Adam 3:56 PM 12-07: the chip kept the earlier pull). Pure. */
export const withPressLast = (status, last) =>
  !status || !Number.isFinite(last?.atMs) || (Number.isFinite(status.last?.atMs) && status.last.atMs >= last.atMs)
    ? status
    : { ...status, last };
export const CALM = new Set(["pulled", "unchanged", "older", "no_board", "saved"]); // the line's plain colour; anything else is red
/** The class of a press's line: plain for a good press, one that missed TwoGun alone included; red for the rest. Pure. */
export const lineTone = (r) => (CALM.has(r?.state) || r?.only === "twogun" ? "" : "bad");
/** The press's first words when the status says no TwoGun sign-in is saved here (status.js signIn): the run still reads every other source, which needs none. */
export const NO_SIGN_IN_LINE =
  "TwoGun needs a new sign-in, so it is not read. Reading the game lines, injuries and lineups…";
/** The press's words before its answer: NO_SIGN_IN_LINE only on the app (no runner) when the status says no sign-in is saved (a press always runs, Adam 12-25); else null. Pure. */
export const earlyLine = (status, runner = null) => (!runner && status?.signIn === false ? NO_SIGN_IN_LINE : null);

/**
 * Wires the button. deps: { doc, now, every, stop, reload() (the board's in-page refresh), runner (the site's, when set: site-src/site-pull.js;
 * else the app's POST /api/pull-now), fetchImpl }. Clicks are taken at the document, since the header is redrawn whole.
 */
export const STATUS_POLL_MS = 15_000; // the status is read at most this often, and only while the page is visible
