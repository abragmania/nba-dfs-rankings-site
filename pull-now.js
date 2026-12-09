// The Pull now button in the board's header and its one line beside it. The words are pure and tested in node; the app's run (POST /api/pull-now,
// server/pullnow/route.js) and the public site's run (site-src/site-pull.js, through GitHub) both end in pullLine's sentence. After a run that
// brought new numbers, `reload` is the board's own in-page refresh (slate-refresh.js createRefresher().tick): never a page reload, his typed
// numbers, picks, tab, console work and scroll stay. The header is redrawn whole (board.js renderTop), so the button and the line are drawn from
// this module's state each time; the line's box is always there, its width fixed, so nothing moves when its words change.
import { esc, shortTime, tipMs, twogunStamp, etStamp } from "./board-util.js";
import { lastName } from "./console-model.js";
import { sourcesSection, sectionsHtml, anyAmber } from "./foot-sections.js";
import { staleOf, withFreshness, claimsFor, outVsFive, keptWords, LINEUP_KEYS } from "./lineup-proposals.js";
import { uploadBlockHtml, postSalaryFile, pickCsv } from "./salary-upload-ui.js"; // the dropdown's Upload salary file (Adam 1:18 PM 12-04), on the site too (Adam 10:21 AM 12-09)

/** An open pull panel stays inside the window (walk-through 12-04, item 9): the panel opens leftward from the chip's right edge, so when the header wraps and the Pull now group lands at the left it ran off the left edge. Measured after each draw and moved sideways by the shortfall. Only a real browser measures (a stand-in document has no layout). */
function keepPanelInWindow(doc, margin = 8) {
  const panel = doc?.querySelector?.(".pnpanel"), win = doc?.defaultView;
  if (!panel?.getBoundingClientRect || !win?.innerWidth) return;
  panel.style.transform = "";
  const r = panel.getBoundingClientRect(), room = doc.documentElement?.clientWidth || win.innerWidth;
  const dx = r.left < margin ? margin - r.left : r.right > room - margin ? room - margin - r.right : 0;
  if (dx) panel.style.transform = `translateX(${Math.round(dx)}px)`;
}

/** TwoGun's board stamp as the page shows every time: Eastern ("Fri, Nov 6, 2:37 PM CT" -> "3:37 PM ET"). Null when missing. Pure. */
export function boardShort(text, refMs = Date.now()) {
  if (typeof text !== "string" || !text.trim()) return null;
  return shortTime(text.trim(), refMs);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const bare = (why) => (typeof why === "string" && why.trim() ? why.trim().replace(/\.+$/, "") : null); // a reason without its own full stop, so the line ends with one
const listed = (a, n = 3) => `${a.slice(0, n).join(", ")}${a.length > n ? ` and ${a.length - n} more` : ""}`;

/** What the saving said, as clauses after the main sentence: not pushed and why, files carried along or left, the publish hook's own words. Pure. */
function savedClauses(saved) {
  if (!saved) return "";
  if (saved.state === "none") return saved.note ? `; ${bare(saved.note)}` : ""; // nothing to commit, but a sync that kept or merged files both sides changed still says so (G62)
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
  const newsWords = r?.news?.status === "failed" ? ` Lineup news not applied: ${bare(r.news.note) ?? "no reason given"}; the board stays on TwoGun's numbers.` : r?.news?.status === "skipped" && !r.news.locked ? ` Lineup news not applied: ${bare(r.news.note) ?? "no reason given"}.` : r?.news?.applied?.length ? ` Lineup news applied: ${plural(r.news.applied.length, "change", "changes")}.` : "";
  const backWords = `${r?.news?.reversed?.length ? ` Put back in, no source has him Out: ${r.news.reversed.join(", ")}.` : ""}${r?.news?.heldBack?.length ? ` Not put back in: ${r.news.heldBack.map((h) => `${h.name} (${bare(h.why)})`).join("; ")}.` : ""}`;
  const cutWords = r?.cut ? ` The pull step had finished, but the run was stopped at its ${r.cut.capS ?? 180} s limit${r.cut.step ? ` during the ${r.cut.step} step` : ""}, so ${r.cut.step ? "that step and the ones after it" : "the steps after it"} did not finish${r.cut.notRebuilt ? "; the board was not rebuilt, so its figures are from the earlier build" : ""}.` : ""; // server/pullnow/core.js parseCycle: a cut run whose pull had finished (G62)
  const siteWords = r?.sitePublish ? ` Site not updated: ${bare(r.sitePublish)}.` : ""; // the cycle's publish step warned (core.js publishWarning)
  const boxWords = r?.boxesMissed ? ` Box scores: ${bare(r.boxesMissed)}.` : ""; // the pull read last night's games the nightly box task missed (core.js missedBoxesOf; Adam's yes to Q79, 12-07)
  const tail = `${r?.alsoFailed?.length ? ` Also failed: ${r.alsoFailed.join(", ")}.` : ""}${cutWords}${siteWords}${boxWords}${newsWords}${backWords}`;
  const others = r?.others?.length ? `; also saved ${r.others.map((o) => `${o.slate}${o.board ? ` (board ${boardShort(o.board)})` : ""}`).join(", ")}` : "";
  const saved = savedClauses(r?.saved);
  switch (r?.state) {
    case "pulled": {
      const players = Number.isInteger(r.players) ? plural(r.players, "player", "players") : "player count missing";
      const moved = Number.isInteger(r.minutesMoved) ? (r.minutesMoved > 0 ? `, minutes moved for ${plural(r.minutesMoved, "man", "men")}` : "") : ", minutes comparison missing";
      return `Pulled ${r.at ?? "(time missing)"} — board ${board ?? "time missing"}, ${players}${moved}${others}${saved}.${tail}`;
    }
    case "unchanged": return `Checked ${r.at ?? "(time missing)"}, no new board${board ? ` (TwoGun still ${board})` : ""}${others}${saved}.${tail}`;
    case "older": return `Checked ${r.at ?? "(time missing)"}, no new board (TwoGun's ${board ?? ""} board is older than the newest saved pull)${others}${saved}.${tail}`.replace("TwoGun's  board", "TwoGun's board");
    case "no_board": return `Checked ${r.at ?? "(time missing)"}: TwoGun has no board for today yet${others}${saved}.${tail}`;
    case "busy": return `Already pulling${r.why ? ` (${bare(r.why)})` : ""}.`;
    case "missing": return `Not pulled: ${bare(r.why) ?? "the TwoGun sign-in is missing on this computer"}.${cutWords}${siteWords}`;
    case "unknown": return `Pull outcome unknown: ${bare(r.why) ?? "the run did not report back"}. Check the board's Pulled time.`;
    default: return `Pull failed${r?.at ? ` at ${r.at}` : ""}: ${bare(r?.why) ?? "no reason was given"}${others}${saved}.${tail}`;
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
export const etClock = (ms) => { const t = etStamp(ms); return t ? t.replace(/^[^,]+, [^,]+, /, "") : null; };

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
    try { r = JSON.parse(line); } catch { continue; }
    if (r?.kind !== "edition") continue;
    const published = Date.parse(r.publishedAt), seen = Date.parse(r.seenAt);
    const label = String(r.edition ?? "").match(/_(\d{2})_(\d{2})(AM|PM)/);
    if (Number.isNaN(published) || (best && published < best.publishedMs)) continue;
    best = { label: label ? `${Number(label[1])}:${label[2]} ${label[3]}` : null, publishedMs: published, seenMs: Number.isNaN(seen) ? null : seen };
  }
  return best;
}

/** The newest time named by `field` in a jsonl change log's text, or null. Pure. */
export function newestTime(text, field) {
  let best = null;
  for (const line of String(text ?? "").split("\n")) {
    if (!line.includes(field)) continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    const ms = Date.parse(r?.[field]);
    if (!Number.isNaN(ms) && (best === null || ms > best)) best = ms;
  }
  return best;
}

const GOOD_RESULT = new Set(["pulled", "unchanged", "older", "no_board"]);
export const resultWords = (r) => ({ pulled: "new board", unchanged: "no new board", older: "no new board", no_board: "no new board", failed: "failed", missing: "failed", not_published: "saved, site not updated", finished: "done", busy: "unknown", unknown: "unknown" })[r] ?? "unknown";
/** " · automatic" for a pull the app ran by itself (server/pullnow/auto-pull.js), else "". Pure. */
export const autoWords = (last) => (last?.auto ? " · automatic" : "");
export const whereWords = (w) => (["desktop", "laptop", "cloud", "this computer"].includes(w) ? w : "where unknown");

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
  const open = runs.filter((r) => OPEN_RUN.has(r?.status) && !(Number.isFinite(r.createdMs) && nowMs - r.createdMs >= STALE_RUN_MS)).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  if (!open.length) return { cloud: "idle" };
  const r = open[0], started = Number.isFinite(r.startedMs) ? r.startedMs : Number.isFinite(r.createdMs) ? r.createdMs : null;
  return { cloud: "running", cloudDetail: r.status === "in_progress" ? "running" : "queued", cloudStartedMs: started };
}

/** The newest completed run of the cloud job, the run input of cloud-run.js cloudEntries: { doneMs, createdMs, conclusion, id (when the run had one) } or null. Callers map their shape first. Pure. */
export function newestDone(runs) {
  const done = (runs ?? []).filter((r) => r?.status === "completed" && Number.isFinite(r.doneMs)).sort((a, b) => b.doneMs - a.doneMs)[0];
  return done ? { doneMs: done.doneMs, createdMs: done.createdMs, conclusion: done.conclusion ?? null, ...(done.id !== undefined && done.id !== null ? { id: done.id } : {}) } : null; // id: the site reads that run's steps (site-pull.js)
}

/**
 * The per-source rows from what is saved. in: { slateName, slate (slate.json or null), entry (the slate's manifest entry or null), bbm ({ checkedMs, changedMs,
 * changedWhy } or null), nba ({ edition (latestEdition), checkedMs } or null), noNews (why the news is not readable here, or null), refMs }.
 * Each row { label, text, note }: text null when no time is known, with the note saying why. Never a stand-in time. Pure.
 */
export function buildSources({ slateName = null, slate = null, entry = null, bbm = null, nba = null, noNews = null, refMs = Date.now() } = {}) {
  const none = slate ? "unknown (not in the slate file)" : "not pulled yet";
  const row = (label, text, note = null) => ({ label, text: text ?? null, note: text ? note : note ?? none });
  const a = slate?.as_of ?? {};
  const hasOwn = Array.isArray(slate?.players) && slate.players.some((p) => typeof p?.proj_own === "number");
  // The ownership has its own saved time only in the board row's stamp; the board's time stands for it only when the slate says ownership came from the board read.
  const ownRaw = slate?.as_of_by_source?.twogun_row?.updated ?? (String(slate?.sources?.proj_own ?? "").startsWith("board_row.json") ? a.board_updated : null);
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
  const news = (label, text, miss) => row(label, text, text ? null : noNews ?? miss);
  const ed = nba?.edition;
  rows.push(
    news("Basketball Monster checked", bbm?.checkedMs ? etStamp(bbm.checkedMs) : null, "unknown (no saved check for this slate)"),
    news("Basketball Monster last change", bbm?.changedMs ? etStamp(bbm.changedMs) : null, bbm?.changedWhy ?? "unknown (no change log)"),
    news("NBA injury report", ed ? `${ed.label ? `${ed.label} edition` : `edition published ${etClock(ed.publishedMs)}`}` : null, "unknown (no saved report edition for this slate)"),
    news("NBA report checked", nba?.checkedMs ? etStamp(nba.checkedMs) : null, "unknown (no saved report check for this slate)"),
  );
  if (entry) {
    const covered = new Set(["TwoGun database row", "projected ownership (database row)"]);
    for (const item of entry.captured ?? []) if (!covered.has(item)) rows.push({ label: item, text: "saved", note: null });
    if (Array.isArray(entry.pulls)) rows.push({ label: "Pulls saved for this slate", text: String(entry.pulls.length), note: null });
    for (const item of entry.missing ?? []) rows.push({ label: item, text: null, note: "not pulled yet", group: "later" });
  }
  return rows.map((r) => ({ label: r.label, text: r.text, note: r.text ? r.note : r.note ?? none, ...(r.group ? { group: r.group } : {}), ...(Number.isFinite(r.atMs) ? { atMs: r.atMs } : {}) }));
}

/** Whether a pull is running anywhere we can see, and why, from the module's state. { busy, why }. Pure. */
export function busyOf(s) {
  const why = [], st = s.status;
  if (s.running) why.push("a pull you started is running");
  if (st?.running?.local && !s.running) why.push(`${st.running.local.auto ? `the automatic ${st.running.local.auto.label}` : "a pull"} is running on this computer since ${etClock(st.running.local.startedMs) ?? "an unknown time"}`);
  if (st?.running?.cloud === "running") why.push(`the cloud job is ${st.running.cloudDetail ?? "running"}${st.running.cloudStartedMs ? ` since ${etClock(st.running.cloudStartedMs)}` : ""}`);
  return { busy: why.length > 0, why: why.join("; ") };
}

/** The summary line's words and class: { summary, title, cls }. Pure. */
export function statusView(s) {
  const st = s.status, b = busyOf(s);
  const cloudUnknown = st?.running?.cloud === "unknown";
  const tail = cloudUnknown ? " · cloud status unknown" : "";
  const title = [b.busy ? `Don't press: ${b.why}` : null, cloudUnknown ? `Cloud status unknown: ${st.running.cloudWhy ?? "GitHub could not be read"}` : null, st?.last?.why ? `Last pull: ${st.last.why}` : null, st?.last?.hook?.length ? `Publish hook: ${st.last.hook.join("; ")}` : null].filter(Boolean).join(". ");
  if (b.busy) return { summary: `Pulling… don't press (${b.why})`, title, cls: "busy" };
  if (!st) return s.statusErr ? { summary: `Pull status unknown (${s.statusErr})`, title: s.statusErr, cls: "unk" } : { summary: "Checking pull status…", title: "", cls: "" };
  if (!st.last) return { summary: `Last pull unknown${tail}`, title: title || "No pull time is saved on this computer", cls: "unk" };
  return { summary: `Last pull ${etStamp(st.last.atMs) ?? "at an unknown time"} · ${whereWords(st.last.where)}${autoWords(st.last)} · ${resultWords(st.last.result)}${tail}`, title, cls: s.statusErr || !GOOD_RESULT.has(st.last.result) ? "unk" : "" }; // the dim dot: the read failed, or the last pull failed or its outcome is unknown
}

// ---------- the freshness tag: one coloured word for "am I current?" (green / amber / red), beside the Pull now button ----------
export const FRESH_WINDOW_MS = 2 * 3_600_000; // the age limits bite only in the 2 hours before the first tip (and after it)
export const FRESH_AMBER_MS = 30 * 60_000;
export const PRESS_SKEW_MS = 5_000; // how much later than a press a pull's stamp must be to end that press's red (clocks of the browser and of the app or GitHub differ a little)
export const FRESH_RED_MS = 60 * 60_000;
const FRESH_REASON_MAX = 60;

/** The earliest tip among the board's rows as an instant, or null when none can be read (then the age limits do not apply). Pure. */
export function firstTipOf(players, refMs = Date.now()) {
  const t = (players ?? []).map((p) => tipMs(p?.tip, refMs)).filter(Number.isFinite);
  return t.length ? Math.min(...t) : null;
}

/** An age as words: "just now", "3 min ago", "1 h 20 min ago". Pure. */
export function ageWords(ms) {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} h${r ? ` ${r} min` : ""} ago`;
}

/** A reason short enough for the one-line tag: whole when it fits; else cut at its last clause end (", " "; " " (") that leaves at least half the room, so it reads whole
 *  ("No TwoGun sign-in is saved on this machine", walk-through 12-01, item 5); else cut with "…". The whole reason stays in the tag's title and the dropdown. Pure. */
export function shortReason(t) {
  const x = String(t ?? "").replace(/\s+/g, " ").trim().replace(/\.+$/, ""), c = x.charAt(0).toUpperCase() + x.slice(1);
  if (c.length <= FRESH_REASON_MAX) return c;
  const ends = [...c.slice(0, FRESH_REASON_MAX + 1).matchAll(/[,;] | \(/g)].map((m) => m.index).filter((i) => i >= FRESH_REASON_MAX / 2);
  return ends.length ? c.slice(0, ends.at(-1)) : `${c.slice(0, FRESH_REASON_MAX - 1).trimEnd()}…`;
}

/** " · pulled 11:14 AM": the newest saved pull's time (the status's "Newest saved pull" row), for the phone's collapsed bar in every state but green, whose words already carry a time; "" when none is known. Pure. */
export function pulledWords(st, nowMs = Date.now()) {
  const ms = (st?.sources ?? []).find((r) => r?.label === "Newest saved pull")?.atMs;
  if (!Number.isFinite(ms)) return "";
  const t = (nowMs - ms >= 24 * 3_600_000 ? etStamp(ms) : etClock(ms))?.replace(/ ET$/, "");
  return t ? ` · pulled ${t}` : "";
}

/**
 * The freshness tag from the pull status: { level: "green" | "amber" | "red" | "busy" | "unk", text, title, cls }. Red: any step failed (the last pull's result or note,
 * or this page's own failed press until a later good pull), or the last pull is over 60 min old inside the 2 hours before the first tip (firstTipMs, null = no age limit). Amber: the light
 * check names a change since the pull, or the pull is 30 to 60 min old in that window. Green otherwise. A pull running, a missing status or no known last pull keep
 * the plain words of statusView. s.nowMs is the clock. Pure.
 */
export function freshnessOf(s) {
  const base = statusView(s), st = s.status;
  if (base.cls === "busy" || !st?.last) return { level: base.cls === "busy" ? "busy" : "unk", text: base.summary, title: base.title, cls: base.cls };
  const nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(), last = st.last, age = Math.max(0, nowMs - last.atMs);
  const when = (age >= 24 * 3_600_000 ? etStamp(last.atMs) : etClock(last.atMs))?.replace(/ ET$/, "") ?? "an unknown time", ageW = ageWords(age);
  const tip = Number.isFinite(s.firstTipMs) ? s.firstTipMs : null, inWindow = tip !== null && nowMs >= tip - FRESH_WINDOW_MS;
  const detail = `Last pull ${etStamp(last.atMs) ?? "at an unknown time"} (${ageW}) · ${whereWords(last.where)}${autoWords(last)} · ${resultWords(last.result)}`;
  const mk = (level, text, extra) => ({ level, text, title: [extra, detail, base.title].filter(Boolean).join(". "), cls: `f${level}` });
  const noteWhy = last.why && !/^not put back in/i.test(last.why) ? last.why : null; // men held back is information, not a failure
  // A failed or unknown press's red ends only at a later pull that went well, clearly after the press (PRESS_SKEW_MS: the browser's clock against the app's or GitHub's);
  // a site publish after it ends only the "saved, site not updated" kind. The press's words stay in the panel's last press.
  const later = (ms) => Number.isFinite(s.lineAtMs) && Number.isFinite(ms) && ms > s.lineAtMs + PRESS_SKEW_MS;
  const pressOver = (GOOD_RESULT.has(last.result) && later(last.atMs)) || (s.lineKind === "saved" && later(st.publishedMs));
  const pressWhy = s.lineCls === "bad" && s.line && !pressOver ? String(s.line).replace(/^Pull failed(?: at .*? ET)?: /, "") : null;
  const badResult = !GOOD_RESULT.has(last.result) && last.result !== "finished";
  const why = noteWhy ?? pressWhy ?? (badResult ? (last.result === "failed" || last.result === "missing" ? "the pull failed" : "the outcome is unknown") : null);
  if (why) return mk("red", `Pull had a problem: ${shortReason(why)}`, `Pull had a problem: ${String(why).replace(/\s+/g, " ").trim()}`);
  if (inWindow && age > FRESH_RED_MS) return mk("red", `Stale: last pull ${ageW}`, "More than 60 minutes since the last pull, and the first tip is within 2 hours");
  const badge = badgeView(st.light);
  if (badge) return mk("amber", st.light.site ? "Lineup read has men Out the board plays: press Pull now" : "TwoGun updated since your pull: press Pull now", badge.text);
  if (inWindow && age >= FRESH_AMBER_MS) return mk("amber", `Pulled ${ageW}: press Pull now`, "30 to 60 minutes since the last pull, and the first tip is within 2 hours");
  return mk("green", `Up to date · pulled ${when} (${ageW})`, st.light ? "The light check sees no change since" : null);
}

/** Escaped text with a leading weekday ("Fri, Nov 6, ...") wrapped so a phone can hide it. Pure. */
const dayHtml = (text) => esc(text).replace(/\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), )(?=[A-Z][a-z]{2} \d)/g, '<span class="pnwd">$1</span>');

const AUTO_NOT_RUN = { skipped: "skipped", missed: "missed", interrupted: "interrupted", started: "running" };
/** The status panel's Automatic pulls rows (server/pullnow/auto-pull.js state.autoPull): the next one or why none, one waiting on a press, the last one run, and every one tonight that did not run (G62). Pure. */
export function autoPullRows(a, kv) {
  const out = ["<h5>Automatic pulls</h5>"];
  out.push(a.next ? kv("Next", esc(`${a.next.label}, ${etClock(a.next.atMs) ?? "time unknown"}`)) : kv("Next", esc(a.why ?? "none tonight"), a.problem ? "pnmiss" : ""));
  if (a.next && a.problem && a.why) out.push(kv("Note", esc(a.why), "pnmiss"));
  const said = (e) => `${e.label}: ${AUTO_NOT_RUN[e.result] ?? resultWords(e.result)}${e.why ? ` (${e.why})` : ""}`;
  if (a.waiting) out.push(kv("Waiting", esc(`${a.waiting}: Pull now is running; it runs when that ends, inside its window`)));
  if (a.last) out.push(kv("Last", esc(said(a.last)), GOOD_RESULT.has(a.last.result) ? "" : "pnmiss"));
  const notRun = (a.notRun ?? []).filter((e) => e !== a.last && e?.label !== a.last?.label); // G62: every automatic pull tonight that did not run, with why
  if (notRun.length) out.push(kv(`Not run (${(a.notRun ?? []).length})`, notRun.map((e) => esc(said(e))).join("<br>"), "pnmiss"));
  return out;
}

/** Every dropdown section from the module's state: Sources first (the status read's per-source rows, plus the page's own Lock, Projection and Numbers), then what the page handed in (setFoot). Pure. */
export const footSectionsOf = (s) => [sourcesSection(s.status?.sources, s.footExtra ?? []), ...(s.foot ?? [])].filter(Boolean);

function panelHtml(s) {
  const st = s.status;
  const kv = (k, v, cls = "") => `<div class="pnrow"><span>${esc(k)}</span><b${cls ? ` class="${cls}"` : ""}>${v}</b></div>`;
  const out = [];
  if (!st) return `<div class="pnpanel" role="region" aria-label="Pull status">${kv("Status", esc(s.statusErr ? `unknown (${s.statusErr})` : "checking…"), s.statusErr ? "pnmiss" : "")}${uploadBlockHtml(s.upload, { app: s.app, pulling: s.running })}</div>`; // the upload never waits on the status read
  const run = st.running ?? {};
  out.push("<h5>Most recent pull</h5>");
  out.push(st.last ? kv("When", dayHtml(etStamp(st.last.atMs) ?? "unknown")) + kv("Where", esc(whereWords(st.last.where))) + kv("Result", esc(resultWords(st.last.result))) + (st.last.auto ? kv("Started by", esc(`the app itself: ${st.last.auto.label ?? "automatic pull"}`)) : "") + (st.last.why ? kv("Note", esc(st.last.why), "pnmiss") : "") : kv("When", "unknown", "pnmiss"));
  if (st.official) { // the NBA's official fives, confirmed or changed, and the one-minute read's own trouble (official-line.js; Adam 9:05 AM 12-07); the read's notes stay in the hover (G64)
    const o = st.official;
    out.push(`<h5>NBA official lineups</h5>${o.line ? `<div class="pnread"${o.note ? ` title="${esc(o.note)}"` : ""}>${esc(o.line)}</div>` : ""}${o.problem ? `<div class="pnread pnmiss">${esc(o.problem)}</div>` : ""}${!o.line && !o.problem && o.note ? `<div class="pnread">${esc(o.note)}</div>` : ""}`);
  }
  if (st.syncNotes?.length) { // files both computers changed, resolved when GitHub's data came down (Pull now's, the lineup check's and sync_down's): whose copy stayed and where the other is kept; newest first
    // one line, the newest sync only (Adam 4:57 PM 12-01: the file-by-file log was unreadable; rule R17); the files are the row's hover. A bring-down that did not happen stays visible, red (G62).
    const e = st.syncNotes[0], miss = e.lines.filter((l) => /not brought down|refus/i.test(l)), files = e.lines.length - miss.length;
    out.push("<h5>Last sync</h5>", `<div class="pnrow" title="${esc(e.lines.join("\n"))}"><span>${dayHtml(etStamp(e.atMs) ?? "unknown")}</span><b>${esc(files ? `${files} file${files === 1 ? "" : "s"} matched with the cloud` : "nothing to match")}</b></div>`);
    for (const l of miss) out.push(`<div class="pnread pnmiss">${esc(l)}</div>`);
  }
  out.push("<h5>Running now</h5>");
  out.push(kv("This computer", run.local ? esc(`yes, since ${etClock(run.local.startedMs)}`) : s.running ? "yes, started here" : st.saving ? esc(`no; saving the last pull to GitHub since ${etClock(st.saving.startedMs) ?? "an unknown time"}`) : "no")); // st.saving: the commit tail after the board was shown (server/pullnow/press.js)
  out.push(kv("Cloud job", run.cloud === "running" ? esc(`${run.cloudDetail ?? "running"}${run.cloudStartedMs ? `, started ${etClock(run.cloudStartedMs)}` : ""}`) : run.cloud === "idle" ? "no" : esc(`unknown (${run.cloudWhy ?? "GitHub could not be read"})`), run.cloud === "unknown" ? "pnmiss" : ""));
  out.push("<h5>Details</h5>", sectionsHtml(footSectionsOf(s), s.secOpen, dayHtml)); // Sources (the status rows), Board checks, Box scores, Site build, Notes: one line each until tapped (Adam 12-01)
  if (st.light) {
    out.push("<h5>Light check</h5>", kv("Checked", dayHtml(etStamp(st.light.atMs) ?? "unknown")));
    for (const u of st.light.unknown ?? []) out.push(kv(u.source, esc(`not read (${u.why})`), "pnmiss"));
    for (const n of st.light.notes ?? []) out.push(kv(n.source, esc(n.text))); // read but left off the badge, counted with why (G62)
    if (st.light.note) out.push(`<div class="pnread">${esc(st.light.note)}</div>`);
  }
  if (st.autoPull) out.push(...autoPullRows(st.autoPull, kv));
  if (st.activeRefusal) out.push(`<div class="pnread pnmiss">${esc(`Automatic pulls, the light check and the lineup check are off: ${st.activeRefusal}`)}</div>`); // this computer is not the active machine (data/config/active-machine.json; server/pullnow/route.js activeGate); the site has no such block: it runs no checks of its own
  if (st.autosave?.line) out.push(`<div class="pnread">${esc(st.autosave.line)}</div>`); // the auto-save of his board inputs: the last save or why it is off (server/pullnow/autosave-core.js autosaveLine; Adam 5:36 PM 12-03, G62)
  if (st.takeover?.line) out.push(`<div class="pnread">${esc(st.takeover.line)}</div>`); // this app's takeover as the active machine, or why it could not take over (server/pullnow/route.js takeOverAtStart; Adam 12-03); plain, never red
  if (s.line) out.push(`<h5>This page's last press</h5><div class="pnlast">${esc(s.line)}</div>`);
  if (s.actions?.length) out.push(`<div class="pnacts">${s.actions.map((a, i) => `<button type="button" class="pnact" data-pn-action="${i}">${esc(a.label)}</button>`).join("")}</div>`); // the press's own buttons (the site's), no longer under the chip on a wide screen
  out.push(uploadBlockHtml(s.upload, { app: s.app, pulling: s.running })); // his DraftKings salary file (salary-upload-ui.js): the app, and the site through its runner (Adam 10:21 AM 12-09)
  out.push(`<div class="pnread">Status read ${esc(etClock(st.readAtMs) ?? "at an unknown time")}${s.statusErr ? esc(`; the latest read failed (${s.statusErr}), so this is the earlier one`) : ""}</div>`);
  return `<div class="pnpanel" role="region" aria-label="Pull status">${out.join("")}</div>`;
}

/** The status summary line and, when open, its panel. Always drawn (its box is reserved), so a header redraw keeps it. Pure. */
export function statHtml(s) {
  const f = freshnessOf(s), v = { summary: f.text, title: f.title, cls: f.cls }, at = f.level === "green" ? "" : pulledWords(s.status, s.nowMs || Date.now()); // at: shown on the phone only (phone.css .pnat)
  return `<span id="pullNowStat" class="pnstat${v.cls ? ` ${v.cls}` : ""}"><button type="button" class="pnsum" data-pn-toggle aria-expanded="${s.open ? "true" : "false"}"${v.title ? ` title="${esc(v.title)}"` : ""}><i class="pndot"></i><span class="pnsumtext">${dayHtml(v.summary)}${at ? `<span class="pnat">${esc(at)}</span>` : ""}</span>${anyAmber(footSectionsOf(s)) ? '<i class="pnwarn" title="A section under Details needs a look"></i>' : ""}<span class="pncaret"></span></button>${s.open ? panelHtml(s) : ""}</span>`;
}

/** The Pull now button's extra class from the tag: " fa" (amber outline) or " fr" (red outline), else "". Pure. */
const btnTone = (s) => { const l = freshnessOf(s).level; return l === "amber" ? " fa" : l === "red" ? " fr" : ""; };

/** The button and its status and line for the header, from the module's state, so a header redraw keeps all three. Pure. */
export function pullNowHtml(s) {
  const b = busyOf(s);
  const title = s.running ? "A pull is running" : b.busy ? `Don't press: ${b.why}` : s.siteTitle ?? "Pull TwoGun's board now, rebuild the slate and save it";
  const text = s.running ? buttonText(s) : b.busy ? "Pulling…" : "Pull now";
  return `<span class="pngroup"><button id="pullNowBtn" class="lsw pullnow${btnTone(s)}" title="${esc(title)}"${b.busy ? " disabled" : ""}>${esc(text)}</button><span class="pnbox">${statHtml(s)}${lineHtml(s)}</span></span>`;
}

/** The badge's words from a light-check answer, or null with nothing to say: { text, title }. Only a difference is ever said; what could not be read goes in the title and the panel, never as "no changes". Pure. */
export function badgeView(light) {
  const changes = light?.changes ?? [];
  if (!changes.length) return null;
  const n = changes.length, words = changes.map((c) => c.text).join(", ");
  const text = light.site ? `The lineup read has ${n} ${n === 1 ? "man" : "men"} Out that the board still plays: ${words}` : `${n} change${n === 1 ? "" : "s"} since your pull: ${words}`;
  const unread = (light.unknown ?? []).map((u) => u.source);
  const kept = changes.filter((c) => c.kept).map((c) => `${c.text}: ${c.kept}`); // an Out kept from a source no longer fresh says so
  const details = changes.filter((c) => c.detail).map((c) => `${c.text}: ${c.detail}`); // a change's men and figures (ownership moved)
  return { text, title: [`${text}. Press to pull.`, kept.length ? `Kept Outs: ${kept.join("; ")}.` : null, details.length ? `${details.join("; ")}.` : null, light.note ?? null, unread.length ? `Not read: ${unread.join(", ")}` : null].filter(Boolean).join(" ") };
}

/**
 * The public site's light check, from what it can read with no server: men its published lineup read has Out whom the published board still plays. Nothing else can be read from a browser, so nothing else is claimed. A near-name match is left out.
 * in: { latest (the baked lineup read, or null), readWhy (why it could not be read, when that is so), players (the board's rows), nowMs }. atMs is the read's own time, null when it has none. Returns { atMs, changes, unknown, site, note }. Pure.
 */
export function publishedChanges({ latest, readWhy = null, players, nowMs }) {
  const gen = Date.parse(latest?.generated_at ?? "");
  const base = { atMs: Number.isNaN(gen) ? null : gen, changes: [], site: true, note: "From the published lineup read only; TwoGun, the NBA report and Monster's news page cannot be read from this site." };
  if (!latest) return { ...base, unknown: [{ source: "Published lineup read", why: readWhy ?? "the site has none for this slate" }] }; // a read with every source stale still gives its kept Outs (Adam 11-13)
  const playing = new Map((players ?? []).filter((p) => p.minutes > 0).map((p) => [String(p.dk_id), p]));
  const out = new Map(), wf = withFreshness(latest, nowMs); // the engine's own claims: kept Outs stand, one a fresh five cancels or two fresh feeds dispute does not count (Adam 11-13)
  for (const team of Object.keys(latest.teams ?? {})) {
    const claims = claimsFor(wf, team), contested = new Set(outVsFive(claims).map((c) => c.id));
    for (const [id, cl] of claims.out) {
      const p = !contested.has(id) && cl.some((c) => !c.near) ? playing.get(String(id)) : null; // a near-name match is left out
      const keptBy = cl.every((c) => c.held) ? [...new Set(cl.map((c) => keptWords(wf, c.key, wf.teams?.[team]?.[c.key])).filter(Boolean))] : [];
      if (p) out.set(p.dk_id, { key: `man:${p.dk_id}:OUT`, text: lastName(p.name), source: "lineups", ...(keptBy.length ? { kept: keptBy.join("; ") } : {}) });
    }
  }
  return { ...base, changes: [...out.values()], unknown: [] };
}

/** Which published read a light answer is from: the slate and the read's time. Pure. */
const lightKey = (s) => `${s.status?.slate ?? ""}|${s.status?.light?.atMs ?? ""}`;

/** The line's box alone: always present, empty until a run ends; the site's key controls sit at its end. The light check's badge takes the same place, so nothing else moves, except that a failed press keeps its words and the badge is hidden while a pull runs. Pure. */
export function lineHtml(s) {
  const actions = (s.actions ?? []).map((a, i) => `<button type="button" class="pnact" data-pn-action="${i}">${esc(a.label)}</button>`).join("");
  const badge = s.running || s.lineCls === "bad" || (s.heldLight != null && s.heldLight === lightKey(s)) ? null : badgeView(s.status?.light); // heldLight: the site's press keeps its result line until the next slate or publish
  if (badge) return `<span id="pullNowLine" class="pnline pnhasbadge" role="status" aria-live="polite"><button type="button" id="pullNowBadge" class="pnbadge" title="${esc(badge.title)}"${busyOf(s).busy ? " disabled" : ""}>${esc(badge.text)}</button>${actions}</span>`;
  return `<span id="pullNowLine" class="pnline${s.lineCls ? ` ${s.lineCls}` : ""}" role="status" aria-live="polite"${s.line ? ` title="${esc(s.line)}"` : ""}><span class="pntext">${esc(s.line ?? "")}</span>${actions}</span>`;
}

/** Whether the board should take the new numbers in place: only when the run says new numbers landed. Pure. */
export const shouldReload = (r) => r?.state === "pulled" || Boolean(r?.news?.applied?.length || r?.news?.reversed?.length); // news that moved a number on an unchanged board reaches the page too
/** The status with a press's own entry (the site's run result `last`, site-pull.js pressLast) as its last pull until a status read has one as new (Adam 3:56 PM 12-07: the chip kept the earlier pull). Pure. */
export const withPressLast = (status, last) => (!status || !Number.isFinite(last?.atMs) || (Number.isFinite(status.last?.atMs) && status.last.atMs >= last.atMs) ? status : { ...status, last });
const CALM = new Set(["pulled", "unchanged", "older", "no_board", "saved"]); // the line's plain colour; anything else is red
/** The press's first words when the status says no TwoGun sign-in is saved here (status.js signIn): the run still reads the injury report and the lineup pages, which need none. */
export const NO_SIGN_IN_LINE = "Not pulled: no TwoGun sign-in is saved on this machine. Still reading the injury report and lineup news…";
/** The press's words before its answer: NO_SIGN_IN_LINE only on the app (no runner) when the status says no sign-in is saved and no refusal is due (a refused press runs nothing, so it reads nothing); else null. Pure. */
export const earlyLine = (status, runner = null) => (!runner && status?.signIn === false && !status?.pressRefusal ? NO_SIGN_IN_LINE : null);

/**
 * Wires the button. deps: { doc, now, every, stop, reload() (the board's in-page refresh), runner (the site's, when set: site-src/site-pull.js;
 * else the app's POST /api/pull-now), fetchImpl }. Clicks are taken at the document, since the header is redrawn whole.
 */
export const STATUS_POLL_MS = 15_000; // the status is read at most this often, and only while the page is visible
export function createPullNow({ doc = globalThis.document, now = Date.now, every = globalThis.setInterval?.bind(globalThis), stop = globalThis.clearInterval?.bind(globalThis), reload, runner = null, fetchImpl = (...a) => fetch(...a), pollMs = doc === globalThis.document ? STATUS_POLL_MS : 0, firstTipMs = null } = {}) {
  const s = { running: false, startedMs: 0, nowMs: 0, label: "Pulling…", siteTitle: runner?.title ?? null, line: "", lineCls: "", actions: [], status: null, statusErr: null, open: false, secOpen: [], foot: [], footExtra: [], app: !runner || runner.upload === true, upload: null }; // app: the salary upload is drawn: the app's route, or the site's runner that takes the file (site-src/site-upload.js; Adam 10:21 AM 12-09)
  let timer = null, polling = null, lastPollMs = -Infinity, lastLineHtml = null, lastFoot = "", presses = 0;
  const tick = () => { s.nowMs = now(); s.firstTipMs = firstTipMs?.() ?? null; }; // the clock and the first tip the tag's ages are read against (redrawn at every status read, so the ages move with it)
  const draw = () => {
    tick();
    const btn = doc?.getElementById("pullNowBtn");
    if (!btn) return;
    const b = busyOf(s), level = freshnessOf(s).level;
    btn.classList?.toggle("fa", level === "amber");
    btn.classList?.toggle("fr", level === "red");
    btn.textContent = s.running ? buttonText(s) : b.busy ? "Pulling…" : "Pull now";
    btn.disabled = b.busy;
    btn.title = s.running ? "A pull is running" : b.busy ? `Don't press: ${b.why}` : s.siteTitle ?? "Pull TwoGun's board now, rebuild the slate and save it";
  };
  const drawStat = () => {
    tick();
    const el = doc?.getElementById("pullNowStat");
    if (el?.parentNode) el.outerHTML = statHtml(s); // a stand-in element (the tests) has no parent: nothing to redraw
    const line = doc?.getElementById("pullNowLine"), lineNow = lineHtml(s);
    if (line?.parentNode && lineNow !== lastLineHtml) { line.outerHTML = lineNow; lastLineHtml = lineNow; } // the badge lives in the line's box
    draw();
    keepPanelInWindow(doc);
  };
  const appStatus = async () => {
    const slate = new URLSearchParams(globalThis.location?.search ?? "").get("slate");
    const r = await fetchImpl(`/api/pull-status${slate ? `?slate=${encodeURIComponent(slate)}` : ""}`, { cache: "no-store" });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body || typeof body !== "object") throw new Error(`the app answered ${r.status}`);
    return body;
  };
  /** One status read: paced by pollMs unless forced, skipped while the page is hidden. A failed read keeps the earlier answer and says so. */
  function poll(force = false) {
    if (polling) return polling; // a read in flight answers every caller
    if (doc?.visibilityState === "hidden") return Promise.resolve();
    if (!force && now() - lastPollMs < Math.max(0, pollMs - 500)) return Promise.resolve();
    lastPollMs = now();
    polling = (async () => {
      await null; // so the assignment below always lands before this ends
      try {
        s.status = withPressLast(await (runner?.status ? runner.status() : appStatus()), s.pressLast);
        s.statusErr = null;
      } catch (e) {
        s.statusErr = e?.message ?? "no answer";
      } finally {
        polling = null;
      }
      drawStat();
    })();
    return polling;
  }
  const show = (text, cls = "", actions = []) => {
    s.line = text ?? ""; s.lineCls = cls; s.actions = actions;
    const el = doc?.getElementById("pullNowLine");
    if (!el) return;
    if (el.parentNode) { lastLineHtml = lineHtml(s); el.outerHTML = lastLineHtml; } // the page: the line's box is drawn afresh in place
    else { el.textContent = s.line; el.className = `pnline${cls ? ` ${cls}` : ""}`; } // a stand-in element (the tests)
  };
  const appRun = async () => {
    try {
      const r = await fetchImpl("/api/pull-now", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const body = await r.json().catch(() => null);
      if (body?.line) return body;
      return { state: "failed", line: `Pull failed: the app answered ${r.status}${body?.error?.message ? ` (${body.error.message})` : ""}.` };
    } catch (e) {
      return { state: "unknown", line: pullLine({ state: "unknown", why: `the app did not answer (${e.message})` }) };
    }
  };
  async function press({ file = null } = {}) { // file: the site's upload, which rides the site runner's press (site-src/site-pull.js run({ upload }))
    if (s.running || busyOf(s).busy) return;
    s.running = true; s.startedMs = now(); s.label = file ? "Uploading…" : runner?.label ?? "Pulling…";
    drawStat(); // the summary says "Pulling…" from the press, not from the next status read
    const early = earlyLine(s.status, runner);
    if (early) show(early, "bad"); // said at once, not after the run's other reads (walk-through 12-01, item 5); the run's own line replaces it
    timer = every?.(draw, 1000) ?? null;
    let result;
    try {
      result = runner ? await runner.run({ progress: (text, label) => { if (label) s.label = label; show(text); draw(); }, ...(file ? { upload: file } : {}) }) : await appRun();
    } catch (e) {
      result = { state: "failed", line: pullLine({ state: "failed", why: e.message }) };
    } finally {
      s.running = false;
      if (timer !== null) stop?.(timer);
      timer = null;
      if (s.status?.running) s.status = { ...s.status, running: { ...s.status.running, local: null, cloud: s.status.running.cloud === "running" ? "idle" : s.status.running.cloud } }; // this run is over; the read below says what else runs
      drawStat(); // the summary's "Pulling… don't press" ends with the answer, not at the next status read (walk-through 12-01, item 5)
    }
    const mine = ++presses;
    s.pressLast = result?.last ?? null; // the site's press names its new pull (site-pull.js pressLast): the chip shows it at once and no status read takes it back (withPressLast)
    if (s.pressLast) s.status = withPressLast(s.status ?? {}, s.pressLast);
    s.lineAtMs = now(); s.lineKind = result.state; // when and of what kind this press's words were: a later good pull (or, for "saved", a publish) ends their red (freshnessOf)
    if (file) s.upload = { busy: false, line: result.line, cls: CALM.has(result.state) ? "" : "bad" }; // the upload's answer under its button too
    show(result.line, CALM.has(result.state) ? "" : "bad", runner?.actions?.(result) ?? []);
    drawStat();
    if (shouldReload(result)) await reload?.();
    if (pollMs) await poll(true);
    if (runner) { s.heldLight = lightKey(s); drawStat(); } // the site's badge cannot clear by itself, so the press's result stays until the published read moves
    // The site's press then watches for its publish on Pages, capped (site-pull.js follow): once served the page takes it and the line says "New numbers live.", else why not (Adam 3:56 PM 12-07).
    if (runner?.follow && result?.follow) {
      const say = (w) => { if (w && presses === mine) { show(`${s.line} ${w}`, s.lineCls, s.actions); drawStat(); } };
      runner.follow(result, { mine: () => presses === mine, live: async () => { await reload?.(); if (pollMs) await poll(true); }, say }).catch((e) => console.warn(`The site's deploy watch stopped (${e?.message ?? e}).`));
    }
    return result;
  }
  /** His salary file posted (salary-upload-ui.js); a slate built from it reaches the page through the same in-page refresh as a pull. */
  async function upload(file) {
    if (runner) { // the site: checked, sent to GitHub and built by the cloud job, followed as a press (site-src/site-upload.js)
      const b = busyOf(s);
      if (b.busy) { s.upload = { busy: false, line: `Not sent: ${b.why}; upload when it ends.`, cls: "bad" }; drawStat(); return null; }
      s.upload = { busy: true, line: `Uploading ${file.name}…`, cls: "" };
      return press({ file });
    }
    s.upload = { busy: true, line: `Uploading ${file.name}…`, cls: "" }; drawStat();
    const r = await postSalaryFile(file, fetchImpl);
    s.upload = { busy: false, line: r.line, cls: r.cls }; drawStat();
    if (r.built) await reload?.();
    if (pollMs) await poll(true);
    return r;
  }
  doc?.addEventListener?.("click", (e) => {
    if (e.target?.closest?.("#pullNowBtn, #pullNowBadge")) { press(); return; } // the badge is Pull now: the same function and the same lock
    if (e.target?.closest?.("[data-pn-upload]")) { if (s.app && !s.upload?.busy && !s.running) pickCsv(doc, upload); return; }
    if (e.target?.closest?.("[data-pn-toggle]")) { s.open = !s.open; drawStat(); return; }
    const sec = e.target?.closest?.("[data-pn-sec]")?.dataset.pnSec;
    if (sec) { s.secOpen = s.secOpen.includes(sec) ? s.secOpen.filter((k) => k !== sec) : [...s.secOpen, sec]; drawStat(); return; } // a section opens and shuts here; a status read redraws the panel with the same ones open
    if (s.open && !e.target?.closest?.(".pnpanel")) { s.open = false; drawStat(); }
    const act = e.target?.closest?.("[data-pn-action]");
    if (act) { const a = s.actions[Number(act.dataset.pnAction)]; if (a) show(a.run() ?? "", "", []); }
  });
  doc?.addEventListener?.("keydown", (e) => { if (e.key === "Escape" && s.open) { s.open = false; drawStat(); } });
  if (pollMs && doc) {
    doc.addEventListener?.("visibilitychange", () => { if (doc.visibilityState !== "hidden") poll(); });
    every?.(() => poll(), pollMs);
    poll(true);
  }
  return { html: () => pullNowHtml({ ...s, nowMs: now(), firstTipMs: firstTipMs?.() ?? null }), press, upload, state: () => ({ ...s }), show, poll,
    /** The page's own sections and Sources rows (board.js): redrawn only when they changed, so a tap in the open panel is never lost to a refresh. */
    setFoot(sections, extra = []) {
      const key = JSON.stringify([sections, extra]);
      if (key === lastFoot) return;
      lastFoot = key; s.foot = sections; s.footExtra = extra; drawStat();    } };
}
