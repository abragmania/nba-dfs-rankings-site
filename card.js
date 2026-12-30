// The player panel (Layout A+C, Adam 11-13): docked on the right of the board when a player's name is clicked; the table shrinks beside it and
// stays live. Esc or its Close ends it, and the keyboard goes back where it was. Top to bottom: header (Lock / Exclude reuse the board's own
// data-lock / data-excl click path, so there is no second save path, with double-double and triple-double chance), Tonight and Stats figure
// tiles (card-tiles.js), his role and minutes block (card-role.js) with his News in full when he has any, the seasons table, the whole season's game log (its own
// scroll box) from /api/player-log, then the efficiency chart (card-usage.js), and the figures' source and as-of time (optimizer
// standard A8), since a name in the lineup or the Out list may open a panel with no row beside it.
// Every missing figure is the board's dash with a reason; nothing is ever zero-filled or borrowed from another player.
// The state (which player, which log) lives in createCardState and the markup in cardHtml, both DOM-free so the swap
// rule is tested: opening a player shows Loading at once, and a log that arrives for a panel since closed or swapped is
// dropped (its request is also aborted).
import { esc, logo, ICON, statusBadge, focusSelector, restDot, wholeText, shortTime, topStamps } from "./board-util.js?v=39d04319b672";
import { gamesProblem, usgCell, usgNote, fetchedAt, logThrough } from "./gamerow.js?v=39d04319b672";
import { shortDay, absenceSpan } from "./absence-view.js?v=39d04319b672";
import { createUsageState, usageHtml, chartModel, fetchUsageHttp, closeUsageHttp } from "./card-usage.js?v=39d04319b672";
import { wireChart } from "./card-chart.js?v=39d04319b672";
import { cardSourceHtml, newsHtml } from "./card-tiles.js?v=39d04319b672";
import { cardFiguresHtml, SEC_DEFAULT, readSecOpen, writeSecOpen } from "./card-figures.js?v=39d04319b672";
import { stripInfoHtml } from "./card-strip.js?v=39d04319b672";
import { bioHtml } from "./card-bio.js?v=39d04319b672";
import { cutHtml } from "./cash-cards.js?v=39d04319b672";
import { starterChipHtml, tonightChip } from "./board-marks.js?v=39d04319b672";

// Why a game's Started cell is a dash (starts.js started_why); a dash is never blank, so a missing box never looks like a bench game. A log with no started field at all (an older baked file) is "unworked".
const START_WHY = {
  nobox: "No box score on file for this game",
  notfound: "Not found in this game's box score",
  dnp: "Did not play",
  damaged: "This game's box score cannot be read",
  nostarter: "Starter not recorded in this box score",
  unworked: "Started not worked out for this log",
};
const startWhy = (g) => (g.started === undefined ? "unworked" : START_WHY[g.started_why] ? g.started_why : "nobox");

/** The one line under the log when the Started column lacks games the box scores should have given: how many have no box and how many boxes cannot be read (the rest, a man not in a box or a DNP, are the box's own word). "" when none. */
export function startsNoteText(games) {
  // Each count names the S column's own word and the dates, so it matches the rows he sees; the USG% note under it counts that column's games, which can differ (a box found for usage that the S join could not match)
  const of = (why) => games.filter((g) => g.started === null && g.started_why === why);
  const none = of("nobox"),
    bad = of("damaged");
  if (!none.length && !bad.length) return "";
  const days = (list) => {
    const d = list.map((g) => shortDay(g.date));
    return d.length > 4 ? `${d.slice(0, 4).join(", ")} and ${d.length - 4} more` : d.join(", ");
  };
  const say = (list, why) =>
    list.length
      ? `S reads "${START_WORD[why]}" for ${list.length} game${list.length === 1 ? "" : "s"} (${days(list)}): ${why === "nobox" ? `no box score of ${list.length === 1 ? "it" : "them"} was found` : `${list.length === 1 ? "its box score" : "their box scores"} cannot be read`}, so whether he started is not known.`
      : "";
  return [say(none, "nobox"), say(bad, "damaged")].filter(Boolean).join(" ");
}
/** The S cell's word when the box score cannot say whether he started. */
const START_WORD = {
  nobox: "no box",
  notfound: "not in box",
  dnp: "DNP",
  damaged: "unread",
  nostarter: "not said",
  unworked: "unknown",
};
/** The header's second line (Adam 12:55 PM 12-23): his salary, then his team against the opponent (its logo between) and the tip in Eastern; a part the slate lacks is left out. */
function matchupHtml(p) {
  // a salary the file gives only as text (a man off the slate's pool) shows as that text
  const said = Number.isFinite(p.salary) ? `$${p.salary.toLocaleString("en-US")}` : p.salary_text;
  const sal = said ? `<span class="csal">${esc(said)}</span>` : "";
  const opp = p.opponent
    ? `<i class="cvs">${p.oppText?.startsWith("vs") ? "vs" : "@"}</i>${logo(p.opponent, "cml")}<b>${esc(p.opponent)}</b>`
    : "";
  const tip = p.tip ? shortTime(p.tip) : null;
  return `${sal}<span class="ptm cmatch"><b>${esc(p.team)}</b>${opp}</span>${tip ? `<span class="ctip">${esc(tip)}</span>` : ""}`;
}

/** The date of the log on show beside its heading, "· through Dec 15" (logThrough), its read time in the hover, with why when it is an older saved copy; "" for a log with no read time. */
function throughHtml(data) {
  const day = logThrough(data);
  if (!day) return "";
  const read = `Read ${fetchedAt(data.fetched_at, null)}${data.games.length ? `; his newest game in it is ${shortDay(data.games[0].date)}` : ""}${typeof data.older_copy === "string" ? `. ${data.older_copy}` : ""}`;
  return ` <span class="thru" title="${esc(read)}">· through ${esc(shortDay(day))}</span>`;
}
const mins = (v) => wholeText(v) ?? "—"; // nearest whole minute (Adam 5:49 PM 12-14)

/** The server's answer -> the card's log state: { state: "ok", data } or { state: "error", message }. A 200 whose body
 *  is not JSON, or has no games list or source, is an error: the card never draws a log it cannot read. */
export function readLogResponse(status, ok, text) {
  let body,
    parseError = null;
  try {
    body = JSON.parse(text);
  } catch (e) {
    parseError = e.message;
  }
  if (!ok) {
    if (parseError) return { state: "error", message: `HTTP ${status} (its error could not be read: ${parseError})` };
    return { state: "error", message: body?.error?.message ?? `HTTP ${status}` };
  }
  if (parseError) return { state: "error", message: `the server sent an unreadable game log (${parseError})` };
  if (!body || !Array.isArray(body.games) || typeof body.source !== "string")
    return { state: "error", message: "the server sent an unreadable game log" };
  const why = gamesProblem(body.games);
  if (why) return { state: "error", message: `the server sent an unreadable game log (${why})` };
  return { state: "ok", data: body };
}

/** How long what lands after the opening waits to be drawn together. */
const SOON_MS = 40;

/** The card's state, DOM-free. fetchLog(player, signal) -> Promise<{ status, ok, text }>; onChange() is called after
 *  every change. Opening a player sets Loading and a new ticket before anything is drawn, so a swap never shows the
 *  previous player's games; an answer whose ticket is stale is dropped. */
export function createCardState({ fetchLog, onChange = () => {}, retryMs = 3000, tries = 10 }) {
  let player = null,
    log = { state: "idle" },
    ticket = 0,
    ctl = null,
    timer = null,
    wake = null;
  const stop = () => {
    ticket++;
    if (ctl) ctl.abort();
    ctl = null;
    if (timer) clearTimeout(timer);
    timer = null;
    if (wake) wake();
    wake = null;
  }; // wake ends a wait at once, so the load returns
  const wait = () =>
    new Promise((resolve) => {
      wake = resolve;
      timer = setTimeout(() => {
        timer = null;
        wake = null;
        resolve();
      }, retryMs);
    });
  const show = (next) => {
    log = next;
    try {
      onChange();
    } catch (e) {
      // A log the card cannot draw becomes the error state, so the card never stays on Loading.
      log = { state: "error", message: `the game log could not be drawn (${e.message})` };
      onChange();
    }
  };
  // A network failure (not an HTTP answer, not an abort) waits and re-reads our own local server: every retryMs, up to `tries` reads in all.
  async function load(p, mine, signal) {
    for (let n = 1; ; n++) {
      let next,
        netFail = null;
      try {
        const r = await fetchLog(p, signal);
        next = readLogResponse(r.status, r.ok, r.text);
      } catch (e) {
        netFail = e.message;
      }
      if (mine !== ticket) return; // the card was closed or swapped while this was in flight
      if (netFail === null) return show(next);
      if (n >= tries)
        return show({
          state: "error",
          message: `the board server could not be reached after ${Math.round((retryMs * tries) / 1000)} seconds (${netFail})`,
        });
      show({ state: "waiting" });
      if (mine !== ticket) return;
      await wait();
      if (mine !== ticket) return;
    }
  }
  return {
    get player() {
      return player;
    },
    get log() {
      return log;
    },
    /** The log as it stands could not be drawn: it becomes the error line. */
    undrawn(e) {
      log = { state: "error", message: `the game log could not be drawn (${e.message})` };
    },
    /** Opens the card for a slate player, or swaps it when one is already open. Returns the load's promise. */
    open(p) {
      if (!p) return Promise.resolve();
      stop();
      const mine = ticket;
      ctl = typeof AbortController === "function" ? new AbortController() : null;
      player = p;
      log = { state: "loading" };
      onChange();
      return load(p, mine, ctl?.signal);
    },
    close() {
      stop();
      player = null;
      log = { state: "idle" };
      onChange();
    },
  };
}

/** The source named under the card's figures, from what the slate file says its salary, projection and ownership
 *  came from: "TwoGun NBA board" for every TwoGun read, else the file's own words, else null. */
export function figureSource(slate) {
  const s = slate?.sources ?? {};
  const said = [s.salary, s.projection, s.proj_own].filter((t) => typeof t === "string" && !t.startsWith("none"));
  if (!said.length) return null;
  return said.some((t) => /board\.csv|board_row|get_nba|twogun/i.test(t)) ? "TwoGun NBA board" : said[0];
}

/** When the source figureSource names was current, as the slate file stamps it: TwoGun's board time for its board, else the named file's own saved time; null when it carries none. */
export function figureAsOf(slate) {
  const source = figureSource(slate);
  if (!source) return null;
  if (source === "TwoGun NBA board") return topStamps(slate).board;
  const own = Object.entries(slate.as_of_by_source ?? {}).find(([file]) => source.startsWith(file));
  return own?.[1]?.saved ?? null;
}

/** Swaps only the header's status badge inside its stable wrapper (a mark moved while the card is open); nothing else in the card is redrawn, so a role box being typed in stays. Returns whether a wrapper was found. */
export function setBadge(root, p, inj, settled = false) {
  const slot = root.querySelector("[data-cbadge]");
  if (!slot) return false;
  slot.innerHTML = statusBadge(p, inj, settled);
  return true;
}

/** The panel's markup for a player and log state. ctx: { dash(title), colourOf(team) -> {t1, t2}, picks: {locked, excluded},
 *  figs: {source, asOf} (the source line at the foot), usage (card-usage.js state; default idle), ui (its tab choice), roleSlot (draw the role block's slot),
 *  inj (the news ruling for his badge), news (his newest status card, shown whole in the News box), limits (dk_id -> his Min % and Max % in the mode in force) }.
 *  A man off the slate's player pool (the Out list: no dk_id) has no Lock or Exclude. */
export function cardHtml(
  p,
  log,
  {
    dash,
    colourOf,
    picks,
    figs = null,
    usage = { state: "idle" },
    ui = { tab: "career", by: null },
    roleSlot = false,
    inj = null,
    settled = false,
    news = null,
    newsState = null,
    limits = {},
    chip = null,
    open = SEC_DEFAULT,
    mates = null,
    bio = null,
    face = null,
  },
) {
  const header = () => {
    const c = colourOf(p.team),
      lk = picks.locked.includes(p.dk_id),
      ex = picks.excluded.includes(p.dk_id);
    const acts =
      p.dk_id == null
        ? ""
        : `<div class="acts"><button class="a-lk${lk ? " on" : ""}" data-lock="${esc(p.dk_id)}">${ICON.lock}${lk ? "Locked" : "Lock"}</button><button class="a-ex${ex ? " on" : ""}" data-excl="${esc(p.dk_id)}">${ICON.x}${ex ? "Excluded" : "Exclude"}</button><button class="a-cn" type="button" data-card-rule="${esc(p.dk_id)}" title="Close this card and start an optimizer rule with ${esc(p.name)} in it">+ Rule</button></div>`;
    return (
      `<div class="ch" style="--t1:${c.t1};--t2:${c.t2}">${logo(p.team, "xl")}<div class="id"><div class="l1"><span class="nm2" title="${esc(p.name)}">${esc(p.name)}</span>${p.positions?.length ? `<span class="pos">${esc(p.positions.join("/"))}</span>` : ""}${starterChipHtml(chip ?? tonightChip(p))}${restDot(p)}</div>` + // name, position tag, then the list's S / B chip (Adam 12:29 PM 12-26)
      `<div class="l2">${matchupHtml(p)}${absenceSpan(p.absence)}</div></div>` + // price and matchup under his name, larger than his vitals (Adam 12:55 PM 12-23)
      bioHtml(bio) + // on the lines under his name (Adam 12-22); "" when nothing is known
      (p.team ? cutHtml(p, face) : "") + // his cut-out photo at the header's right; the team logo when there is none
      `<div class="chb">` + // one toolbar row under all of that: Lock, Exclude, Console, GM Mode, and ESC at the far right (Adam 12-22)
      acts +
      (p.team
        ? `<span class="cnbtns"><button class="a-cn" type="button" data-card-console="${esc(p.team)}" title="Close this card and open ${esc(p.team)}'s page in the Console">Console</button><button class="a-cn" type="button" data-card-gm="${esc(p.team)}" title="Close this card and open ${esc(p.team)} in GM Mode">GM Mode</button></span>`
        : "") + // L10 (Adam 10:17 AM 12-04): the card's way to his team's Console page; 12-21: and to GM Mode, side by side
      `<button class="close" data-card-close title="Close (Esc)"><kbd>ESC</kbd>&#10005;</button></div>` +
      `</div>`
    );
  };
  // started: true -> a coloured S; false -> blank (came off the bench); anything else (null, or an old answer without it) -> a faint word, never a blank, so a missing box never reads as a bench game.
  const startCell = (g) =>
    g.started === true
      ? `<td class="gs on" title="Started (box score)">S</td>`
      : g.started === false
        ? `<td class="gs"></td>`
        : `<td class="gs no" title="${START_WHY[startWhy(g)]}"><span class="nb">${START_WORD[startWhy(g)]}</span></td>`;
  // the line over a man's first game with a new team (Adam 1:31 PM 12-30); above his whole log when he has yet to play for tonight's team
  const tradedLine = (team) => `<tr class="traded"><td colspan="14">Traded to ${esc(team)}</td></tr>`;
  const logTable = (games) =>
    `<table class="log"><thead><tr><th class="l">Date</th><th class="l">Opp</th><th class="l">Result</th><th class="gs" title="Started (box score)">S</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>3PM</th><th>Stl</th><th>Blk</th><th>TO</th><th title="Usage rate, Basketball-Reference game log">USG%</th><th class="s">DK</th></tr></thead><tbody>` +
    (games[0].team && p.team && !games.some((g) => g.team === p.team) ? tradedLine(p.team) : "") +
    games
      .map(
        (g, i) =>
          `<tr><td class="d">${esc(shortDay(g.date))}</td><td class="o">${esc(g.home_away)} ${esc(g.opp)}</td><td class="r ${g.result === "W" ? "w" : "l"}">${esc(g.result)} ${esc(g.score)}</td>${startCell(g)}<td>${mins(g.min)}</td><td>${g.pts}</td><td>${g.reb}</td><td>${g.ast}</td><td>${g.fg3m}</td><td>${g.stl}</td><td>${g.blk}</td><td>${g.to}</td>${usgCell(g.date, usage)}<td class="k">${g.dk.toFixed(2)}</td></tr>` +
          (g.team && games[i + 1]?.team && games[i + 1].team !== g.team ? tradedLine(g.team) : ""),
      )
      .join("") +
    `</tbody></table>`;
  const gameLog = () => {
    if (log.state === "waiting")
      return `<div class="sec">This season's games</div><div class="cardmsg">Waiting for the board server…</div>`;
    if (log.state === "loading" || log.state === "idle")
      return `<div class="sec">This season's games</div><div class="cardmsg">Loading the game log…</div>`;
    if (log.state === "error")
      return `<div class="sec">This season's games</div><div class="cardmsg err">No game log for ${esc(p.name)}: ${esc(log.message)}</div>`;
    const games = log.data.games; // the whole season, newest first
    if (!games.length)
      return `<div class="sec">This season's games</div><div class="cardmsg">${esc(p.name)} has no regular-season games this season yet (${esc(log.data.source)} lists none).${throughHtml(log.data)}</div>`;
    return `<div class="sec">This season's games${throughHtml(log.data)}</div><div class="logscroll">${logTable(games)}</div>${usgNoteHtml(games)}${startsNoteHtml(games)}`;
  };
  const startsNoteHtml = (games) => {
    const n = startsNoteText(games),
      f = log.data.starts?.first;
    return n
      ? `<div class="gsnote"${f ? ` title="${esc(`First unreadable box score file: ${f.file} (${f.why})`)}"` : ""}>${esc(n)}</div>`
      : "";
  };
  const usgNoteHtml = (games) => {
    const n = usgNote(games, usage);
    return n ? `<div class="ue-warn logwarn">${esc(n)}</div>` : "";
  };
  // One column (Adam 4:02 PM 12-10): the header and the control strip (role buttons, minutes boxes, everything gathered about his minutes and status) stay above the body and never collapse; then the
  // figures (card-figures.js), his news when he has any, this season's game log, the seasons table (Adam 12-22: this season first), and the efficiency charts at the bottom.
  const strip = `<div class="cstrip">${roleSlot ? `<div class="crole" data-crole></div>` : ""}<div class="cinfo">${stripInfoHtml(p, { dash, log, chip, inj, settled })}</div></div>`;
  const u = usageHtml(p, usage, ui, { dash }); // the seasons table, then the chart's own box
  return (
    header() +
    strip +
    `<div class="pbody">${cardFiguresHtml(p, { dash, limits, open, mates })}${newsHtml(p, news, dash, newsState)}${gameLog()}<div class="pbot">${u}</div>${cardSourceHtml(p, figs, dash)}</div>`
  );
}

const fetchLogHttp = async (p, signal) => {
  const r = await fetch(`/api/player-log?name=${encodeURIComponent(p.name)}&team=${encodeURIComponent(p.team)}`, {
    signal,
  });
  return { status: r.status, ok: r.ok, text: await r.text() };
};

/** Whether an Escape key press closes the open panel. It does not while a confirm is up (Esc answers that), when something else already took the key,
 *  or in a text box of the page behind it (a cell editor's Esc cancels its edit); a box inside the panel closes it. Pure, tested. */
export function escapeCloses({ key, defaultPrevented = false, confirmOpen = false, inPanel = false, typing = false }) {
  return key === "Escape" && !defaultPrevented && !confirmOpen && (inPanel || !typing);
}

/** Whether a mouse press closes the open panel: only a press outside it, not on the page's scroll bar, not under a confirm, and not on a man's name (a name opens his
 *  card: closing first moved the page under the click, so the click was lost and Esc was needed; the click swaps the card instead, Adam, walk-through 12-14, item 8). Pure, tested. */
export function pressClosesCard({ open = false, inPanel = false, onRoot = false, inConfirm = false, onName = false }) {
  return open && !inPanel && !onRoot && !inConfirm && !onName;
}

/** Wires the panel. ctx: { root (element the panel is added to), dash(title), colourOf(team), picks() -> {locked, excluded},
 *  figs() -> {source, asOf}, current(p) -> the player as the board holds him now (his figures follow an override),
 *  roles(p, slot) -> draws his role and minutes block (card-role.js) into the slot beside his news, when given,
 *  marks(id) -> the board's marks for him ({ inj, news }), onDock(open) -> called after the panel opens or closes (the page beside it changes width),
 *  limits() -> the Min % and Max % of the mode in force (its boxes are in the figures table), around(draw) -> runs a redraw with an open number box lifted out and put back (cell-editor.js) }.
 *  Open: body gets "card-docked" and board.css makes room for the panel on the right; the page stays live and scrolls on its own. */
export function initCard({
  root,
  dash,
  colourOf,
  picks,
  figs = () => null,
  current = (p) => p,
  roles = null,
  marks = () => null,
  newsState = () => null,
  onDock = () => {},
  limits = () => ({}),
  rows = () => null,
  around = (draw) => draw(),
  head = () => null,
}) {
  const el = document.createElement("aside");
  // A photo that does not load is hidden, so his logo shows under it (cash-view.js's rule)
  const noImage = new Set();
  el.className = "card";
  el.id = "card";
  el.hidden = true;
  el.setAttribute("aria-label", "Player panel");
  root.append(el);
  let back = null; // what had the keyboard when the panel opened: the control, and how to find it again after a redraw
  let shown = null; // the dk_id (or name) on show, so a swap starts at the top and a redraw for the same man keeps his place
  const remember = () => {
    const a = document.activeElement;
    back = a && a !== document.body ? { el: a, sel: focusSelector(a) } : null;
  };
  const giveBack = () => {
    if (!back) return;
    const panel = document.getElementById("opt");
    const to = back.el.isConnected ? back.el : (back.sel && document.querySelector(back.sel)) || panel;
    if (to === panel) panel?.setAttribute("tabindex", "-1");
    to?.focus({ preventScroll: true });
    back = null;
  };
  // The panel's right:0 (board.css) is already measured from the inside edge of the page's scroll bar, so it needs no offset of its own.
  // His row in the table behind is lit while his panel is open. A style rule, not a class, so every redraw of the rows keeps it.
  const lit = document.createElement("style");
  root.append(lit);
  const mark = (p) => {
    const row = p && p.dk_id != null ? `tr[data-row="${CSS.escape(String(p.dk_id))}"]` : null;
    const rule = row
      ? `${row} td{background-color:color-mix(in srgb,var(--am) 9%,transparent)!important}${row} td:first-child{box-shadow:inset 3px 0 var(--am)!important}`
      : "";
    if (lit.textContent !== rule) lit.textContent = rule; // a rule written again restyles the whole page
  };
  // His bio line (card-bio.js): asked once per man for the page's life; a man with none, or an answer that could not be read, has no line. The card draws at once and again when it lands.
  const bios = new Map(),
    askedBio = new Set();
  const bioKey = (p) => `${p.team}|${p.name}`;
  const askBio = (p) => {
    const k = bioKey(p);
    if (!p.team || !p.name || askedBio.has(k)) return;
    askedBio.add(k);
    fetch(`/api/player-bio?name=${encodeURIComponent(p.name)}&team=${encodeURIComponent(p.team)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => {
        if (a?.bio) bios.set(k, a.bio);
        if (a?.bio && state.player && bioKey(state.player) === k) soon();
      })
      .catch((e) => {
        askedBio.delete(k); // asked again at his next opening
        console.warn(`The bio line for ${p.name} could not be read:`, e);
      });
  };
  // What lands after the card is up (his games, his usage, his bio line) is drawn together, once: each used to redraw the whole card, three or four times an opening (Adam 1:27 PM 12-30).
  let due = null;
  const soon = () => {
    due ??= setTimeout(() => {
      due = null;
      if (!state.player) return;
      try {
        render();
      } catch (e) {
        state.undrawn(e); // a log the card cannot draw becomes its error line, never a card left on Loading
        render();
      }
    }, SOON_MS);
  };
  const render = () => {
    clearTimeout(due);
    due = null;
    const p = state.player && current(state.player);
    if (p) askBio(p);
    const opening = Boolean(p) && el.hidden,
      closing = !p && !el.hidden;
    if (opening) remember();
    const inCard = el.contains(document.activeElement); // the log and the figures redraw it as they arrive: the keyboard stays in it
    const who = p ? String(p.dk_id ?? p.name) : null,
      same = who !== null && who === shown;
    // A redraw keeps where he was: the panel's scroll, the game log's own, and the control that had the keyboard.
    const held = {
      top: same ? (el.querySelector(".pbody")?.scrollTop ?? 0) : 0,
      log: same ? (el.querySelector(".logscroll")?.scrollTop ?? 0) : 0,
      sel: inCard ? focusSelector(document.activeElement) : null,
    };
    el.hidden = !p;
    document.body.classList.toggle("card-docked", Boolean(p));
    if (p && opening) placeTop();
    shown = who;
    mark(p);
    const m = p ? marks(p.dk_id) : null,
      src = p ? head(p) : null;
    around(() => {
      el.innerHTML = p
        ? cardHtml(p, state.log, {
            dash,
            colourOf,
            picks: picks(),
            figs: figs(),
            usage: usage.usage,
            ui: usage.ui,
            roleSlot: Boolean(roles),
            inj: m?.inj ?? null,
            settled: m?.settled ?? false,
            news: m?.news ?? null,
            chip: m?.chip ?? null,
            open: readSecOpen(localStorage),
            newsState: newsState(),
            limits: limits(),
            mates: rows(),
            bio: bios.get(bioKey(p)) ?? null,
            face: src && !noImage.has(src) ? src : null,
          })
        : "";
    }); // a Min % or Max % box open in the card stays open across the redraw
    if (p && roles) roles(p, el.querySelector("[data-crole]"));
    if (p && same) {
      const body = el.querySelector(".pbody");
      if (body) body.scrollTop = held.top;
      const log = el.querySelector(".logscroll");
      if (log) log.scrollTop = held.log;
    }
    if (opening || (p && inCard && same && !document.activeElement?.classList?.contains("ov-in")))
      ((held.sel && !opening && el.querySelector(held.sel)) || el.querySelector("[data-card-close]"))?.focus({
        preventScroll: true,
      }); // an open number box (put back by around) keeps the keyboard
    if (!p) giveBack();
    if (opening || closing) onDock(Boolean(p));
    const box = el.querySelector(".ue-chart"); // the usage chart, when drawn: hook its crosshair and tooltip
    if (box) wireChart(box, chartModel(usage.usage.data, usage.ui));
  };
  const usage = createUsageState({
    fetchUsage: fetchUsageHttp,
    closeUsage: closeUsageHttp,
    onChange: () => {
      if (state.player) soon();
    },
  });
  const state = createCardState({
    fetchLog: fetchLogHttp,
    onChange: () => (state.player && state.log.state !== "loading" ? soon() : render()), // opening and closing are drawn at once
  });
  const close = () => {
    usage.close();
    state.close();
  };
  el.addEventListener(
    "error",
    (e) => {
      if (!e.target?.classList?.contains("cc-hs")) return;
      noImage.add(e.target.getAttribute("src"));
      e.target.classList.add("gone");
    },
    true,
  );
  // A section opened or shut is kept for every card and reload (card-figures.js SEC_KEY); the toggle event does not bubble, so it is caught on the way down.
  el.addEventListener(
    "toggle",
    (e) => {
      const d = e.target;
      if (d?.matches?.("details.cfd[data-sec]")) writeSecOpen(localStorage, d.dataset.sec, d.open);
    },
    true,
  );
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-card-close]")) return close();
    const tab = e.target.closest("[data-ue-tab]"),
      by = e.target.closest("[data-ue-by]");
    if (tab) {
      usage.ui.tab = tab.dataset.ueTab;
      render();
    }
    if (by) {
      usage.ui.by = by.dataset.ueBy;
      render();
    }
  });
  // G96: on a desktop the panel floats over the list, from the header's bottom edge down (rem off the root); the header scrolls away, so the top follows it.
  const placeTop = () => {
    const hd = document.querySelector(".top"),
      rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    el.style.setProperty("--cardtop", hd ? `${Math.max(0, hd.getBoundingClientRect().bottom) / rem}rem` : "0rem");
  };
  window.addEventListener(
    "scroll",
    () => {
      if (state.player) placeTop();
    },
    { passive: true },
  );
  window.addEventListener("resize", () => {
    if (state.player) placeTop();
  });
  // A click outside the panel closes it (a swap to another man's name still works: it opens right after); not while a confirm is up, not on the page's scroll bar.
  document.addEventListener("mousedown", (e) => {
    const t = e.target;
    if (
      pressClosesCard({
        open: Boolean(state.player),
        inPanel: el.contains(t),
        onRoot: t === document.documentElement,
        inConfirm: Boolean(t?.closest?.(".cfm")),
        onName: Boolean(t?.closest?.("[data-dk-id],[data-out-name]")),
      })
    )
      close();
  });
  document.addEventListener("keydown", (e) => {
    if (!state.player) return;
    const t = e.target,
      typing = Boolean(t?.matches?.("input, textarea, select, [contenteditable]"));
    if (
      escapeCloses({
        key: e.key,
        defaultPrevented: e.defaultPrevented,
        confirmOpen: Boolean(document.querySelector(".cfm")),
        inPanel: el.contains(t),
        typing,
      })
    )
      close();
  });
  return {
    /** Opens the panel for a slate player (swaps it when already open); the usage figures load beside the game log. */
    open(p) {
      if (!p) return;
      usage.open(p);
      state.open(p);
    },
    close,
    /** Redraws the header's Lock / Exclude state after picks change. */
    refresh() {
      if (state.player) render();
    },
    /** A mark moved (the news-aware status): only the header badge and the News box are swapped, so a role box being typed in stays. */
    badge() {
      const p = state.player && current(state.player);
      if (!p) return;
      const m = marks(p.dk_id);
      setBadge(el, p, m?.inj ?? null, m?.settled);
      const box = el.querySelector("[data-cnews]");
      if (box) box.outerHTML = newsHtml(p, m?.news ?? null, dash, newsState());
    },
  };
}
