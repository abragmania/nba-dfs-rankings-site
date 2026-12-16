// The Pull now freshness tag and its words: the age limits, the first tip, the age and pulled words and the freshness verdict, moved out of pull-now.js.
import { esc, tipMs, etStamp } from "./board-util.js";
import { etClock, GOOD_RESULT, resultWords, autoWords, whereWords, statusView, badgeView } from "./pull-now.js";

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
  const h = Math.floor(m / 60),
    r = m % 60;
  return `${h} h${r ? ` ${r} min` : ""} ago`;
}

/** A reason short enough for the one-line tag: whole when it fits; else cut at its last clause end (", " "; " " (") that leaves at least half the room, so it reads whole
 *  ("No TwoGun sign-in is saved on this machine", walk-through 12-01, item 5); else cut with "…". The whole reason stays in the tag's title and the dropdown. Pure. */
export function shortReason(t) {
  const x = String(t ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.+$/, ""),
    c = x.charAt(0).toUpperCase() + x.slice(1);
  if (c.length <= FRESH_REASON_MAX) return c;
  const ends = [...c.slice(0, FRESH_REASON_MAX + 1).matchAll(/[,;] | \(/g)]
    .map((m) => m.index)
    .filter((i) => i >= FRESH_REASON_MAX / 2);
  return ends.length ? c.slice(0, ends.at(-1)) : `${c.slice(0, FRESH_REASON_MAX - 1).trimEnd()}…`;
}

/** " · pulled 11:14 AM": the newest saved pull's time (the status's "Newest saved pull" row), for the phone's collapsed bar in every state but green, whose words already carry a time; "" when none is known. Pure. */
export function pulledWords(st, nowMs = Date.now()) {
  const ms = (st?.sources ?? []).find((r) => r?.label === "Newest saved pull")?.atMs;
  if (!Number.isFinite(ms)) return "";
  const t = nowMs - ms >= 24 * 3_600_000 ? etStamp(ms) : etClock(ms); // keeps its "ET": the phone names the zone like every other time (walk-through 12-14, item 7)
  return t ? ` · pulled ${t}` : "";
}

/**
 * The freshness tag from the pull status: { level: "green" | "amber" | "red" | "busy" | "unk", text, title, cls }. Red: any step failed (the last pull's result or note,
 * or this page's own failed press until a later good pull), or the last pull is over 60 min old inside the 2 hours before the first tip (firstTipMs, null = no age limit). Amber: the light
 * check names a change since the pull, or the pull is 30 to 60 min old in that window. Green otherwise. A pull running, a missing status or no known last pull keep
 * the plain words of statusView. s.nowMs is the clock. Pure.
 */
export function freshnessOf(s) {
  const base = statusView(s),
    st = s.status;
  if (base.cls === "busy" || !st?.last)
    return { level: base.cls === "busy" ? "busy" : "unk", text: base.summary, title: base.title, cls: base.cls };
  const nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now(),
    last = st.last,
    age = Math.max(0, nowMs - last.atMs);
  const when =
      (age >= 24 * 3_600_000 ? etStamp(last.atMs) : etClock(last.atMs))?.replace(/ ET$/, "") ?? "an unknown time",
    ageW = ageWords(age);
  const tip = Number.isFinite(s.firstTipMs) ? s.firstTipMs : null,
    inWindow = tip !== null && nowMs >= tip - FRESH_WINDOW_MS;
  const detail = `Last pull ${etStamp(last.atMs) ?? "at an unknown time"} (${ageW}) · ${whereWords(last.where)}${autoWords(last)} · ${resultWords(last.result)}`;
  const mk = (level, text, extra) => ({
    level,
    text,
    title: [extra, detail, base.title].filter(Boolean).join(". "),
    cls: `f${level}`,
  });
  // TwoGun has no board yet and the night's slate stands on his salary file: said in plain words, not red (the rest of the pull read its news)
  if (last.result === "no_board" && st.slateFromSalary && !last.why)
    return mk("green", `TwoGun's board is not up yet; tonight's slate is from your salary file; news read at ${when}`, "No TwoGun board row for today yet");
  const noteWhy = last.why && !/^not put back in/i.test(last.why) ? last.why : null; // men held back is information, not a failure
  // A failed or unknown press's red ends only at a later pull that went well, clearly after the press (PRESS_SKEW_MS: the browser's clock against the app's or GitHub's);
  // a site publish after it ends only the "saved, site not updated" kind. The press's words stay in the panel's last press.
  const later = (ms) => Number.isFinite(s.lineAtMs) && Number.isFinite(ms) && ms > s.lineAtMs + PRESS_SKEW_MS;
  const pressOver =
    (GOOD_RESULT.has(last.result) && later(last.atMs)) || (s.lineKind === "saved" && later(st.publishedMs));
  const pressWhy =
    s.lineCls === "bad" && s.line && !pressOver ? String(s.line).replace(/^Pull failed(?: at .*? ET)?: /, "") : null;
  const badResult = !GOOD_RESULT.has(last.result) && last.result !== "finished";
  const why =
    noteWhy ??
    pressWhy ??
    (badResult
      ? last.result === "failed" || last.result === "missing"
        ? "the pull failed"
        : "the outcome is unknown"
      : null);
  if (why)
    return mk(
      "red",
      `Pull had a problem: ${shortReason(why)}`,
      `Pull had a problem: ${String(why).replace(/\s+/g, " ").trim()}`,
    );
  if (inWindow && age > FRESH_RED_MS)
    return mk(
      "red",
      `Stale: last pull ${ageW}`,
      "More than 60 minutes since the last pull, and the first tip is within 2 hours",
    );
  const badge = badgeView(st.light);
  if (badge)
    return mk(
      "amber",
      st.light.site
        ? "Lineup read has men Out the board plays: press Pull now"
        : "TwoGun updated since your pull: press Pull now",
      badge.text,
    );
  if (inWindow && age >= FRESH_AMBER_MS)
    return mk(
      "amber",
      `Pulled ${ageW}: press Pull now`,
      "30 to 60 minutes since the last pull, and the first tip is within 2 hours",
    );
  return mk("green", `Up to date · pulled ${when} (${ageW})`, st.light ? "The light check sees no change since" : null);
}

/** Escaped text with a leading weekday ("Fri, Nov 6, ...") wrapped so a phone can hide it. Pure. */
export const dayHtml = (text) =>
  esc(text).replace(/\b((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), )(?=[A-Z][a-z]{2} \d)/g, '<span class="pnwd">$1</span>');

export const AUTO_NOT_RUN = { skipped: "skipped", missed: "missed", interrupted: "interrupted", started: "running" };
