// What the pull dropdown says to Adam, and what stays in its closed Details. The one choice of it: SHOWN is the short list of causes he sees, each put there on purpose because he can feel it on the board or
// has to act on it; anything else the app has to say (a new message too) is Details by default, whole and in its own words (pull-now.js detailsHtml). The app, the phone and the public site draw from here.
// Pure; tested in tests/pull_causes.test.mjs.
import { etStamp } from "./board-util.js?v=43091dec631d";
import { stuckSources } from "./pull-sources.js?v=43091dec631d";
import { flagsOf } from "./foot-sections.js?v=43091dec631d";
import { footSectionsOf, problemListOf } from "./pull-now.js?v=43091dec631d";
import { freshnessOf, twogunMiss, needsSignIn } from "./pull-now-fresh.js?v=43091dec631d";

/**
 * The short list: cause -> { tone, clears }. tone "bad" is a red line and turns the badge's dot red: only what he can act on (freshnessOf). "quiet" is a plain line and never does: the app sees to it by
 * itself, and the line says how where it does. clears: what ends the line. The sentences are in causesOf. How each source stands is not here: it is its own row above these lines (pull-sources.js).
 * A save to GitHub is not among them: it retries itself, and one that has failed for an hour is a line of the Details (pull-now.js; Adam 12-27).
 * night: still shown once every game has started; the others ask for what no longer matters then, so they are Details only.
 */
export const SHOWN = Object.freeze({
  "page-lost": { tone: "bad", night: true, clears: "the page reads the app again" },
  "pull-failed": { tone: "bad", clears: "a later pull that went well" },
  "site-key": { tone: "bad", clears: "a new GitHub key and a press" },
  "source-stuck": { tone: "bad", clears: "a good read of that source" },
  "twogun-signin": { tone: "bad", clears: "a new sign-in and a read of TwoGun" },
  "auto-failed": { tone: "quiet", clears: "a later pull that went well" },
  "news-failed": { tone: "quiet", clears: "the lineup news put on the board" },
  "site-lineups": { tone: "quiet", clears: "a publish that has the men Out" },
  "site-behind": { tone: "quiet", night: true, clears: "a later publish of the site" },
  "our-minutes": { tone: "quiet", clears: "a pull that works our minutes out" },
  "no-projection": { tone: "quiet", clears: "a projection he types, or a DK/min of ours for the man" },
  twogun: { tone: "quiet", clears: "TwoGun's board read by a pull" },
  starters: { tone: "quiet", clears: "the man dropped in place on the Console's depth chart" },
});

/** Whether a built slate stands on his DraftKings salary file (tools/salary_slate.mjs writes the label). One copy for the app's status and the site's. Pure. */
export const isSalarySlate = (slate) => /salary file/i.test(String(slate?.label ?? ""));

const clock = (ms) =>
  etStamp(ms)
    ?.replace(/^[^,]+, [^,]+, /, "")
    .replace(/ ET$/, "") ?? null;
const named = (names, n = 3) =>
  `${names.slice(0, n).join(", ")}${names.length > n ? ` and ${names.length - n} more` : ""}`;

/** The one line on TwoGun, or null when its board was read or its row in the sources says all there is (pull-sources.js). A look after the last pull that read TwoGun again ends what that pull said of it (twogunMiss). Pure. */
function twogunText(st) {
  const last = st?.last ?? null,
    light = st?.light ?? null;
  const board = (st?.sources ?? []).find((r) => r?.label === "TwoGun board")?.text ?? null,
    kept = board ? ` Its numbers here are from ${board.replace(/ ET$/, "")}.` : "";
  const { failed, refused } = twogunMiss(st),
    onSalary = " Running on your salary file.";
  if (needsSignIn(st)) return `TwoGun needs a new sign-in.${st.slateFromSalary ? onSalary : kept}`; // only he can renew it
  // a board TwoGun has up that the last pull did not take is said as that, with the pull's own reason, never as no board (tools/twogun_pull.mjs RefusedBoardError)
  if (refused) {
    const why =
      String(last.why ?? "")
        .trim()
        .replace(/\.+$/, "") || "the pull gave no reason";
    return `TwoGun has a board up that the app did not take: ${why}.${st?.slateFromSalary ? onSalary : kept}`;
  }
  if (st?.slateFromSalary) {
    if ((light?.changes ?? []).some((c) => c?.source === "twogun"))
      return "TwoGun has posted its board. The app's next pull takes it.";
    return `TwoGun ${failed ? "could not be read" : "has no board tonight"}.${onSalary}`;
  }
  if (last?.result !== "no_board") return null;
  const day = new Date(last.atMs).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  return String(st.slate ?? "").startsWith(day)
    ? `TwoGun has no board up now.${kept}`
    : "TwoGun has no board yet today. Upload your salary file to start without it.";
}

/** The sentence for the freshness verdict's cause (pull-now-fresh.js freshnessOf names it). It asks for a press only where nothing reads by itself: the public site, or a copy of the app (no `refresh`). Pure. */
function freshText(id, s) {
  const st = s.status,
    itself = Boolean(st?.refresh),
    changes = st?.light?.changes ?? [];
  return {
    "page-lost": "This page has lost the app, so nothing here is updating. Reload the page.",
    "pull-failed": `Your last pull failed, so the board may be old. ${itself ? "The app tries again by itself." : "Press Pull now."}`,
    "site-key": "GitHub did not take the saved key, so nothing was pulled. Press Replace key.",
    "source-stuck": `The app tried and could not bring in ${stuckSources(s).join(" or ")}. Press Pull now.`,
    "twogun-signin": twogunText(st),
    "auto-failed": `The last pull did not finish${itself ? ". The app tries again by itself." : ", so the numbers are from before it."}`,
    "news-failed": "The last pull could not put the lineup news on the board. The next lineup check does.",
    "site-lineups": `The lineup pages have ${named(changes.map((c) => c.text))} Out. The site takes ${changes.length === 1 ? "him" : "them"} out at its next update.`,
    "site-behind": "The public site shows older numbers until its next update.",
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
  const fresh = freshnessOf(s).cause;
  if (fresh) add(fresh, freshText(fresh, s));
  add(st && needsSignIn(st) ? "twogun-signin" : "twogun", twogunText(st));
  const flags = flagsOf(footSectionsOf(s)),
    who = (cause) => flags.filter((f) => f.cause === cause).flatMap((f) => f.who ?? []);
  if (flags.some((f) => f.cause === "our-minutes"))
    add("our-minutes", "Our minutes did not load for some men. The next pull works them out again.");
  const bare = who("no-projection"),
    unsure = who("starters");
  if (bare.length)
    add("no-projection", `No projection for ${named(bare)}. Type one to use ${bare.length === 1 ? "him" : "them"}.`);
  if (unsure.length) add("starters", `Starters to place: ${named(unsure, 4)}. Drag them on the Console's depth chart.`);
  const top = (id) => Boolean(SHOWN[id]) && (!s.allStarted || SHOWN[id].night === true);
  const placed = [...found].map(([id, text]) => ({
    id,
    place: top(id) ? "top" : "details",
    tone: SHOWN[id]?.tone ?? null,
    text,
  }));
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
  if (/no NBA games/i.test(why)) return "none, no games today";
  return /^every automatic pull/.test(why) ? "none left tonight" : "not set yet";
}
