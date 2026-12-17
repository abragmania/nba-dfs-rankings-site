// What the pull dropdown says to Adam, and what stays in its closed Details. The one choice of it: SHOWN is the short list of causes he sees, each put there on purpose because he can feel it on the board or
// has to act on it; anything else the app has to say (a new message too) is Details by default, whole and in its own words (pull-now.js detailsHtml). The app, the phone and the public site draw from here.
// Pure; tested in tests/pull_causes.test.mjs.
import { etStamp } from "./board-util.js";
import { flagsOf } from "./foot-sections.js";
import { footSectionsOf, problemListOf } from "./pull-now.js";
import { freshnessOf } from "./pull-now-fresh.js";

/**
 * The short list: cause -> { tone, clears }. tone "bad" is a red line and turns the badge's dot red; "quiet" is a plain line and never does. clears: what ends the line. The sentences are in causesOf.
 * TwoGun is quiet whatever happened to it: the board runs without it.
 * night: still shown once every game has started; the others ask for what no longer matters then, so they are Details only.
 */
export const SHOWN = Object.freeze({
  "page-lost": { tone: "bad", night: true, clears: "the page reads the app again" },
  "pull-failed": { tone: "bad", clears: "a later pull that went well" },
  "site-key": { tone: "bad", clears: "a new GitHub key and a press" },
  "news-failed": { tone: "bad", clears: "a pull that puts the lineup news on the board" },
  "board-old": { tone: "bad", clears: "a pull" },
  "twogun-moved": { tone: "bad", clears: "a pull" },
  "site-lineups": { tone: "bad", clears: "a publish that has the men Out" },
  "site-behind": { tone: "bad", night: true, clears: "a later publish of the site" },
  "report-old": { tone: "bad", clears: "a newer injury report, read by a pull or the light check" },
  "lineups-unread": { tone: "bad", clears: "one lineup page read again" },
  "marks-unsaved": { tone: "bad", night: true, clears: "an auto-save or a pull that reaches GitHub" },
  "our-minutes": { tone: "bad", clears: "a pull that works our minutes out" },
  "no-projection": { tone: "bad", clears: "a projection he types, or a DK/min of ours for the man" },
  twogun: { tone: "quiet", clears: "TwoGun's board read by a pull" },
  starters: { tone: "quiet", clears: "the man dropped in place on the Console's depth chart" },
});

export const UNREAD_MS = 30 * 60_000; // a working value: the lineup pages unread this long are said; a single failed look is not

/** Whether a built slate stands on his DraftKings salary file (tools/salary_slate.mjs writes the label). One copy for the app's status and the site's. Pure. */
export const isSalarySlate = (slate) => /salary file/i.test(String(slate?.label ?? ""));

const clock = (ms) => etStamp(ms)?.replace(/^[^,]+, [^,]+, /, "").replace(/ ET$/, "") ?? null;
const named = (names, n = 3) => `${names.slice(0, n).join(", ")}${names.length > n ? ` and ${names.length - n} more` : ""}`;
const SIGN_IN = /refused the saved sign-in|no TwoGun sign-in is saved|sign-in is now unknown/i;

/** The one line on TwoGun, or null when its board was read. A look after the last pull that read TwoGun again ends what that pull said of it. Pure. */
function twogunText(st) {
  const last = st?.last ?? null,
    light = st?.light ?? null;
  const board = (st?.sources ?? []).find((r) => r?.label === "TwoGun board")?.text ?? null,
    kept = board ? ` Its numbers here are from ${board.replace(/ ET$/, "")}.` : "";
  const looks = (light?.unknown ?? []).filter((u) => u?.source === "TwoGun board"),
    readSince = light?.atMs > last?.atMs && !light.site && !looks.length;
  const failed = last?.only === "twogun" && !readSince,
    signIn = looks.some((u) => SIGN_IN.test(u.why ?? "")) || (failed && SIGN_IN.test(last.why ?? ""));
  if (st?.slateFromSalary) {
    if ((light?.changes ?? []).some((c) => c?.source === "twogun")) return "TwoGun has posted its board. Press Pull now to use it.";
    return failed || signIn
      ? "TwoGun could not be read. Running on your salary file."
      : "TwoGun has no board tonight. Running on your salary file.";
  }
  if (signIn) return `TwoGun needs a new sign-in.${kept}`;
  if (failed) return `TwoGun could not be read at the last pull.${kept}`;
  if (last?.result !== "no_board") return null;
  const day = new Date(last.atMs).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return String(st.slate ?? "").startsWith(day)
    ? `TwoGun has no board up now.${kept}`
    : "TwoGun has no board yet today. Upload your salary file to start without it.";
}

/** The sentence for the freshness verdict's cause (pull-now-fresh.js freshnessOf names it). Pure. */
function freshText(id, s) {
  const changes = s.status?.light?.changes ?? [];
  return {
    "page-lost": "This page has lost the app, so nothing here is updating. Reload the page.",
    "pull-failed": "The last pull failed, so the board may be old. Press Pull now.",
    "site-key": "GitHub did not take the saved key, so nothing was pulled. Press Replace key.",
    "news-failed": "The last pull could not put the lineup news on the board. Press Pull now.",
    "board-old": "The board is getting old this close to the first game. Press Pull now.",
    "twogun-moved": "TwoGun changed its board since your pull. Press Pull now.",
    "site-lineups": `The lineup pages have ${named(changes.map((c) => c.text))} Out, but the board still plays ${changes.length === 1 ? "him" : "them"}. Press Pull now.`,
    "site-behind": "The last pull did not reach the public site, so the site shows older numbers. Press Pull now.",
  }[id];
}

/**
 * Everything the pull status has to say, each once: [{ id, place: "top" | "details", tone, text }]. "top" is what Adam sees, one plain sentence a cause, in SHOWN's order; "details" is every raw line of the
 * Problems list in its own words, so the lead loses nothing. s: the Pull now module's state. Pure.
 */
export function causesOf(s) {
  const st = s.status ?? null,
    found = new Map();
  const add = (id, text) => {
    if (text && !found.has(id)) found.set(id, text);
  };
  const nowMs = Number.isFinite(s.nowMs) && s.nowMs > 0 ? s.nowMs : Date.now();
  const fresh = freshnessOf(s).cause;
  if (fresh) add(fresh, freshText(fresh, s));
  add("twogun", twogunText(st));
  if (st?.reportOld) add("report-old", "The NBA injury report here is old or missing, so a late Out may not show. Press Pull now.");
  const down = (st?.light?.down ?? []).find((d) => d?.source === "lineups" && nowMs - d.sinceMs >= UNREAD_MS);
  if (down) add("lineups-unread", `No lineup page could be read since ${clock(down.sinceMs)}, so starting fives may be old.`);
  const unsaved = st?.autosave?.unsavedMs;
  if (Number.isFinite(unsaved)) add("marks-unsaved", `Your marks and minutes from ${clock(unsaved)} are not saved to GitHub. Press Pull now.`);
  const flags = flagsOf(footSectionsOf(s)),
    who = (cause) => flags.filter((f) => f.cause === cause).flatMap((f) => f.who ?? []);
  if (flags.some((f) => f.cause === "our-minutes")) add("our-minutes", "Our minutes did not load for some men. Press Pull now.");
  const bare = who("no-projection"),
    unsure = who("starters");
  if (bare.length) add("no-projection", `No projection for ${named(bare)}. Type one to use ${bare.length === 1 ? "him" : "them"}.`);
  if (unsure.length) add("starters", `Starters to place: ${named(unsure, 4)}. Drag them on the Console's depth chart.`);
  const top = (id) => Boolean(SHOWN[id]) && (!s.allStarted || SHOWN[id].night === true);
  const placed = [...found].map(([id, text]) => ({ id, place: top(id) ? "top" : "details", tone: SHOWN[id]?.tone ?? null, text }));
  const order = Object.keys(SHOWN);
  return [
    ...placed.filter((c) => c.place === "top").sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
    ...placed.filter((c) => c.place === "details"),
    ...problemListOf(s).map((text) => ({ id: "raw", place: "details", tone: null, text })),
  ];
}

/** What Adam sees, and nothing else. Pure. */
export const shownOf = (s) => causesOf(s).filter((c) => c.place === "top");

/** The next automatic pull in a few plain words (server/pullnow/auto-pull.js state.autoPull): its time, or why there is none; the pull's own name and any trouble are in Details. Pure. */
export function nextPullWords(a) {
  if (a?.next) return clock(a.next.atMs) ?? "soon";
  const why = String(a?.why ?? "");
  if (/^off\b/i.test(why)) return "off on this computer";
  if (/no NBA games/i.test(why)) return "none, no games today";
  return /^every automatic pull/.test(why) ? "none left tonight" : "not set yet";
}
