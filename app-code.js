// What an open board does with the pull status's word on the app's own code (server/pullnow/app-level.js: { commit, line }). The page knows the commit it was served with from its own stamp
// (server/server.js stampApp), never from the first status it reads, which may already be a newer app's. The public site has no stamp and its status carries no commit, so nothing here moves it.

/** A reload held back for less than this says nothing: most holds are a box he is typing in. */
export const HELD_SAY_MS = 10_000;
const TRIED_KEY = "nbaboard.code.tried";
/** The line of a page that reloaded for a commit and is still not on it, or that could not note that it reloads. */
export const STUCK_LINE = "This page could not move itself onto the newer code: close this tab and open the app again.";
const heldLine = (wait) => `Newer code is ready. The page will reload by itself when ${wait}.`;

/** The commit the app stamped into this page, or null (the public site, an app that does not know its own). */
export const stampOf = (doc = globalThis.document) =>
  doc?.querySelector?.('meta[name="app-commit"]')?.getAttribute("content") || null;

/** The commits this tab has reloaded for, kept across the reload. add() answers whether it was really kept: with no storage a reload could repeat for ever, so there is none. */
export function triedCommits(store = () => globalThis.sessionStorage) {
  const read = () => {
    try {
      const list = JSON.parse(store().getItem(TRIED_KEY) ?? "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return []; // no storage, or not a list: add() then finds out whether anything can be kept
    }
  };
  return {
    has: (commit) => read().includes(commit),
    add(commit) {
      try {
        store().setItem(TRIED_KEY, JSON.stringify([...read(), commit]));
      } catch (e) {
        console.warn("The reload onto newer code could not be noted, so the page does not reload:", e.message);
      }
      return read().includes(commit);
    },
  };
}

/**
 * from: the commit this page came from (stampOf). held(): what a reload has to wait for, in words that follow "when", or "" when nothing would be lost. tried: triedCommits(). reload(): loads the page again.
 * show(line): draws the warning line, "" to clear it.
 * Returns take(code), called with each status read: a commit other than the page's own means a new app has taken over, which reloads the page, at most once for each commit.
 */
export function createCodeWatch({ from, held, tried, reload, show, now = Date.now }) {
  let line = "",
    since = null, // since when the reload has been held back (ms)
    gone = false;
  const say = (text) => {
    if (text !== line) show((line = text));
  };
  return (code) => {
    if (!code || gone) return;
    const own = code.line ?? "";
    if (!from || !code.commit || code.commit === from) {
      since = null;
      return say(own);
    }
    if (tried.has(code.commit)) return say(STUCK_LINE);
    const wait = held();
    if (wait) {
      since ??= now();
      return say(now() - since >= HELD_SAY_MS ? heldLine(wait) : own);
    }
    if (!tried.add(code.commit)) return say(STUCK_LINE);
    gone = true;
    reload();
  };
}

/** What he has begun in the optimizer's Rules or Ownership and not added: the open editor, a man or a number in a quick form, a number in the ownership form. */
const ruleBegun = (doc) =>
  Boolean(doc.querySelector('#opt .lge, #opt .qrs [data-op="qrmanx"]')) ||
  [
    ...doc.querySelectorAll(
      '#opt .qrs input[data-qr="group.amt"], #opt .qrs input[data-qr="group.pct"], #opt .qrs input[data-qr^="iff.fx."], #opt input[data-lr]',
    ),
  ].some((el) => el.value.trim() !== "");

/**
 * What a reload would cut off or lose now, in words that follow "when"; "" for nothing. What leave-saves.js sends as the page goes, and what the browser keeps (settings, the Constellation's slots, the
 * re-optimize settings), is not here. running, late, typing: a build, Late Optimize, a box he is in. scenario, cash, gm, cv: those screens (board.js). doc: the page, read for what only its markup shows.
 */
export function reloadWaits({ running, late, typing, scenario, cash, gm, cv, doc }) {
  if (running) return "the build is done";
  if (typing) return "you are done with the box you are in";
  if (late) return "you leave Late Optimize";
  const teams = scenario.unsaved();
  if (teams.length)
    return `you save or clear your ${teams.join(" and ")} what-if${teams.length > 1 ? "s" : ""} on the Scenario tab`;
  if (ruleBegun(doc)) return "you save or clear the rule you have started in the optimizer";
  if (doc.querySelector("body.ent-on, body.lsw-on")) return "you leave the Entries page";
  if (cash.changes().length) return "you clear your changes on Cash ranks";
  if (gm.on() && doc.querySelector("[data-gm-tonight]")) return "you press Back to tonight in GM Mode";
  if (cv.isOn() && doc.querySelector("[data-wiclear]")) return "you clear your what-if on the Constellation tab";
  return "";
}
