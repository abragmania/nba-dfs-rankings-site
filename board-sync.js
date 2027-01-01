// The board page's slate-list sync, the check-all and the Pull now button, moved out of board.js.
import { slateRefMs } from "./board-util.js?v=e7dc6eeb05b0";
import { followNewest } from "./slate-refresh.js?v=e7dc6eeb05b0";
import { createPullNow, firstTipOf, allStarted } from "./pull-now.js?v=e7dc6eeb05b0";
import { createCodeWatch, reloadWaits, stampOf, triedCommits } from "./app-code.js?v=e7dc6eeb05b0";
import { loadsOpen, loadSlate, renderUpdLine, renderSources, drawTop, formHasFocus } from "./board-load.js?v=e7dc6eeb05b0";
import { S, api, panel, scenarioConsole, scenarioTab, cash, gm, cv, refresher, boardMarks } from "./board.js?v=e7dc6eeb05b0";

/** Re-reads the slate list: a slate that appeared joins the menu, and the board moves to it when he was on the previous newest (slate-refresh.js followNewest); an older pick stays. */
let syncing = false;
async function syncSlates() {
  if (syncing || loadsOpen || !S.name) return;
  syncing = true;
  let what = "the slate list could not be read";
  try {
    const r = followNewest({ before: S.slates, fresh: (await api("/api/slates")).slates, showing: S.name });
    if (r.slates === S.slates) return;
    if (r.switchTo) {
      // Held while a build runs, a form or the slate menu has focus, late swap or the console is open; the list is kept as it was, so the next check tries again.
      if (
        panel.running() ||
        formHasFocus() ||
        document.activeElement?.id === "slateSel" ||
        panel.lateSwap() ||
        scenarioConsole.isOn()
      )
        return;
      what = `could not open ${r.switchTo}`;
      await loadSlate(r.switchTo, r.slates);
    } else {
      S.slates = r.slates;
      drawTop();
    }
  } catch (e) {
    S.upd = { ...S.upd, failed: { ms: Date.now(), reason: `${what} (${e.message})` } };
    renderUpdLine();
  } finally {
    syncing = false;
  }
}
let checking = null;
/** One look for new numbers: the slate list, then the slate on show. A look asked for while one is out is that one, so whoever waits on it waits for its end. */
export const checkAll = () =>
  (checking ??= (async () => {
    await syncSlates();
    if (!loadsOpen) await refresher.tick();
    boardMarks.note(); // the last game may have started since the news was read: its age line goes then, with no new read
  })().finally(() => {
    checking = null;
  }));
/** Whether the box he is in holds something typed that it has not taken up yet. */
const halfTyped = (el = document.activeElement) => el?.defaultValue !== undefined && el.value !== el.defaultValue;
const takeCode = createCodeWatch({
  from: stampOf(),
  tried: triedCommits(),
  held: () =>
    reloadWaits({
      running: panel.running(),
      late: panel.lateSwap(),
      typing: formHasFocus() || halfTyped(),
      scenario: scenarioTab,
      cash,
      gm,
      cv,
      doc: document,
    }),
  reload: () => location.reload(),
  show: (line) => {
    S.codeLine = line;
    renderSources();
  },
}); // a new app under an open page, and the line when the app could not be moved onto newer code (app-code.js)
export const pullNow = createPullNow({
  onStatus: (st) => takeCode(st?.code),
  reload: () => checkAll(),
  runner: globalThis.nbadfsSitePull ?? null,
  firstTipMs: () => firstTipOf(S.players, slateRefMs(S.name) ?? Date.now()),
  started: (nowMs) => allStarted(S.players, nowMs, slateRefMs(S.name) ?? nowMs),
  shown: () => {
    const e = S.slates?.find((x) => x.slate === S.name);
    return e && "active" in e ? { name: S.name, pullable: e.pullable } : null;
  }, // only a day with two slates carries `active` (server.js offeredSlates)
}); // the header's Pull now (pull-now.js); new numbers land through the refresh above
