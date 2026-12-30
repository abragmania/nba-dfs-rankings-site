// The board page's markup builders: each takes what it draws and returns html; board.js puts it on the page. Moved out of board.js
// unchanged (file split, 11-17). Every figure is read as given; a missing one is shown as an em dash with a title, never zero.
import { tiers, notes } from "./highlight.js?v=593ecc9f548e";
import { esc, logo, isoToEastern, ICON, topStamps, byTip } from "./board-util.js?v=593ecc9f548e";
import { badgeHtml, noMinutesTeams } from "./sources-panel.js?v=593ecc9f548e";
import { hasResettable } from "./player-table.js?v=593ecc9f548e";
import { borderStyle } from "./game-borders.js?v=593ecc9f548e";
import { themeHtml } from "./theme.js?v=593ecc9f548e";
import { poolSwitchHtml, poolCounts, DEFAULT_POOL_VIEW } from "./pool-view.js?v=593ecc9f548e";
import { PAST_SLATE_WORDS } from "./slate-refresh.js?v=593ecc9f548e"; // a past slate opened by its address: named in the menu, never shown as another night (Adam 1:20 PM 12-01)

export function slateLabel(name) {
  const m = name.match(/^(\d{4})-(\d{2})-(\d{2})-(.+)$/);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return `${day} · ${m[4][0].toUpperCase()}${m[4].slice(1)}`;
}

/** One header group: a small caption over a segmented control, so the header reads as three short groups instead of one long string of buttons. */
const group = (caption, buttons) =>
  `<div class="tgrp"><span class="tcap">${caption}</span><span class="vtabs">${buttons}</span></div>`;
/** The two screens Adam lives in, apart from the rest and larger (Adam 10:45 AM 12-28). */
const mainTabs = (buttons) => `<div class="tgrp tmain"><span class="vtabs">${buttons}</span></div>`;

/** The time now in Eastern, to the second, for the header's clock (Adam 12:51 PM 12-21). ms: an instant, now when not given. */
export const clockNow = (ms = Date.now()) =>
  `${new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "America/New_York" })} ET`;

/** The slate on show: its date as plain words when it is the only one there is (Adam 12:51 PM 12-21), else the menu. The hidden box keeps its name where the page reads it (#slateSel).
 *  The date on show is called the slate's: it stands beside the live clock, and after midnight read as today's (12-26). With two slates the menu says which one, main or late: with no weekday, so the top bar still fits. */
function slateHtml(slates, name, s) {
  if (slates.length === 1 && slates[0].slate === name)
    return `<span class="slate one"><span class="slcap">Slate</span> ${esc(slateLabel(name).replace(/ · Main$/, ""))}</span><input type="hidden" id="slateSel" value="${esc(name)}">`;
  return `<select class="slate" id="slateSel">${slates.some((x) => x.slate === name) ? "" : `<option value="${esc(name)}" selected>Slate ${esc(slateLabel(name).replace(/ · Main$/, ""))} · ${s.games.length} game${s.games.length === 1 ? "" : "s"} · ${PAST_SLATE_WORDS}</option>`}${slates.map((x) => `<option value="${esc(x.slate)}"${x.slate === name ? " selected" : ""}>${esc(slateLabel(x.slate).replace(/^\w+, /, ""))}</option>`).join("")}</select>`;
}

/** The header: slate and clock, the Board, Lineups and Tools groups, problem badges, Pull now and theme. `panel` and `pullNow` are the page's own. */
export function topHtml({
  s,
  slates,
  name,
  view,
  news,
  consoleOn,
  scenarioOn,
  minutesOn,
  logOn,
  cvOn,
  panel,
  pullNow,
  theme,
  when,
}) {
  // scenarioOn, logOn: the Scenario and Log tabs' states; undefined (a page that has not wired the tab) shows no button for it
  const { injuries, injuriesAbsent } = topStamps(s);
  const badges = badgeHtml({
    injuriesMissing: injuriesAbsent && !when(injuries),
    projProblem: s.proj_problem ?? "",
    teams: noMinutesTeams(s),
  });
  return `<div class="brand"><span class="mk"></span>NBA_BOARD<small>dk classic</small></div>
${slateHtml(slates, name, s)}<span class="tclock" id="topClock" title="Eastern time now">${clockNow()}</span>
${mainTabs(`<button data-view="list" class="${view === "lineups" || consoleOn || scenarioOn || minutesOn || logOn || cvOn ? "" : "on"}">Player list</button><button data-view="lineups" class="${view === "lineups" && !consoleOn && !scenarioOn && !minutesOn && !logOn && !cvOn ? "on" : ""}">Lineups${panel.newLineups?.() ? ` <b class="new-mark">NEW</b>` : ""}</button>`)}
${group("Board", `<button data-bv="gm" aria-pressed="false">GM Mode</button><button data-bv="cash" aria-pressed="false">Cash ranks</button><button data-bv="inj" aria-pressed="false">Injuries</button>`)}
${group("Lineups", `<button data-entab="1">Entries</button><button data-lswtab="1" hidden>Old Entries page</button><button id="lsBtn" class="lsw${panel.lateSwap() ? " on" : ""}"${panel.lateSwap() ? " data-late" : ""} title="${panel.lateSwap() ? "Leave Late Optimize" : "Late Optimize: put your started men in their spots, lock the men you want in every lineup, and fill the rest from games not started"}"${panel.running() ? " disabled" : ""}>${ICON.lock} Late Optimize</button>`)}
${group("Tools", `<button id="csBtn" class="${consoleOn ? "on" : ""}${news?.need ? " need" : ""}" title="${news?.need ? "Lineup news that needs your look (open the Console: All teams)" : consoleOn ? "Back to the board" : "Scenario console: minutes and usage when men sit, and tonight's lineup news"}">Console${news?.n ? ` <b>${news.n}</b>` : ""}</button>${scenarioOn === undefined ? "" : `<button id="snBtn" class="${scenarioOn ? "on" : ""}" title="${scenarioOn ? "Back to the board" : "What if a man sits: where his minutes and usage go in our engine, with your edits saved and armed"}">Scenario</button>`}${cvOn === undefined ? "" : `<button id="cvBtn" class="${cvOn ? "on" : ""}" title="${cvOn ? "Back to the board" : "Build a cash lineup by hand: eight stars, the best men for each, the optimizer's finishes"}">Constellation</button>`}${logOn === undefined ? "" : `<button id="lgBtn" class="${logOn ? "on" : ""}" title="${logOn ? "Back to the board" : "Every change to a man's projection, minutes, In or Out and role on this slate, and who made it"}">Log</button>`}<button id="mwBtn" class="${minutesOn ? "on" : ""}" title="${minutesOn ? "Back to the board" : "What drives each man's minutes tonight"}">Minutes</button>`)}
${badges ? `<div class="stamps">${badges}</div>` : ""}
${pullNow.html()}
${themeHtml(theme)}`; // the theme switch is back on the top line, right of Pull now and Late Optimize (Adam 5:12 PM 12-03, "put it back on the front page"; the button renamed from Pin slots, Adam 9:39 PM 12-08)
}

/** The games strip (numbers light up by tier, see highlight.js: game totals in house amber, team totals in the team's own colour). */
export function gamesHtml({ slateGames, players, game, fives, colourOf, when, dash }) {
  const games = byTip(slateGames);
  const gameTotals = games.map((g) => (typeof g.total === "number" ? g.total : null));
  const gt = tiers(gameTotals),
    gn = notes(gameTotals, "game total");
  const flat = games.flatMap((g, gi) => [g.away, g.home].map((t) => ({ gi, t })));
  const implied = flat.map(({ gi, t }) => (typeof games[gi].implied?.[t] === "number" ? games[gi].implied[t] : null));
  const it = tiers(implied),
    inotes = notes(implied, "team total");
  // Back-to-back (Adam 11-14): the team code's colour says it, orange on the second night, blue when the team plays again tomorrow; the flags ride every man (server/slate/back-to-back.js).
  const restOf = (t) => {
    const m = players.find((p) => p.team === t);
    return m?.rest_b2b2nd
      ? { cls: " b2b2", title: `${t} played last night: second night of a back-to-back` }
      : m?.rest_plays_tomorrow
        ? { cls: " b2b1", title: `${t} plays again tomorrow: first night of a back-to-back` }
        : { cls: "", title: "" };
  };
  const side = (g, t, k) => {
    const ip = implied[k];
    const fav = g.favourite === t;
    const sp = g.spread;
    const c = colourOf(t);
    const rest = restOf(t);
    const note = typeof sp !== "number" ? "" : sp === 0 ? (t === g.home ? "PK" : "") : fav ? sp.toFixed(1) : ""; // the favourite's line only, a pick'em by the home team (Adam 7:25 PM 12-15)
    return `<div class="side${fav ? " fav" : ""}" style="--t1:${c.t1}">${logo(t, "lg")}<b class="code${rest.cls}"${rest.title ? ` title="${esc(rest.title)}"` : ""}>${esc(t)}${rest.cls ? `<i class="b2bdot${rest.cls}"></i>` : ""}</b><small class="spr" title="${fav ? "Favourite" : "Underdog"}">${esc(note)}</small>${ip === null ? `<span class="ip">${dash("no implied points in this slate file")}</span>` : `<span class="ip t-${it[k]}" style="--tc:${c.t1}"${inotes[k] ? ` title="${esc(inotes[k])}"` : ""}>${ip.toFixed(1)}</span>`}</div>`;
  };
  const bd = (g) => {
    const s = borderStyle(fives?.[g.game]);
    return s ? ` cf" style="${s}` : "";
  }; // thin green/yellow border halves from the News tab's confirmed fives
  return games
    .map(
      (g, gi) =>
        `<div class="game${game === g.game ? " sel" : ""}${bd(g)}" data-game="${esc(g.game)}"><div class="gh"><span class="tip">${esc(when(g.tip) ?? "—")}</span><span class="tot">O/U ${gameTotals[gi] === null ? dash("no total in this slate file") : `<b class="t-${gt[gi]}" style="--tc:var(--am)"${gn[gi] ? ` title="${esc(gn[gi])}"` : ""}>${gameTotals[gi].toFixed(1)}</b>`}</span></div>${side(g, g.away, gi * 2)}${side(g, g.home, gi * 2 + 1)}</div>`,
    )
    .join("");
}

/** A season-figure column's tooltip: its basis, then this season's as-of time (and last season's when an LY figure shows). */
export function headTitle(slate, players, c) {
  const f = slate?.season_figures?.[c.key];
  const at = (m) =>
    m?.as_of
      ? `as of ${new Date(m.as_of).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}, ${isoToEastern(m.as_of) ?? m.as_of}`
      : `not loaded${m?.error ? ` (${m.error})` : ""}`;
  // Comb% is our AB% alone while TwoGun's ownership is not in (server/ownership/live.js): the head's hover says so first
  // (the words come with the slate's own_model, so this browser file imports nothing from the server's ownership code)
  if (c.key === "proj_own" && slate?.own_model?.comb_basis === "ab")
    return `${slate.own_model.comb_words ?? "Comb% is our AB% alone"}. ${c.head}`;
  if (c.key === "min_usual")
    return slate?.min_usual_pull
      ? `${c.head}, from the board row of the ${slate.min_usual_pull} pull (TwoGun NBA board)`
      : c.head;
  if (!f) return c.head;
  const ly = players.some((p) => p[c.key + "_tag"] === "LY");
  return `${c.head}, Basketball-Reference, ${at(f.this_season)}${ly ? `; 2025-26 figures (LY) ${at(f.last_season)}` : ""}`;
}

/**
 * The men the Locked pill counts and its filter shows (walkthrough 12-14, item 2). Outside Late Optimize: his board locks. In it (late:
 * lsView's answer): the men the Late run holds, every Started and Lock man in the slots (late.held), because that run is sent exactly these
 * men and none of the board locks (lateswap-run.js lsBuild, lineup/build-route.js). Pure.
 */
export const pillLocked = (boardLocked, late) => (late ? (late.held ?? Object.keys(late.pinned ?? {})) : boardLocked);

/** Locked and Starred filter chips with their counts (only men still on the slate are counted); 0 is dim but clickable. Between
 *  them, where the Excluded chip sat, the In / Out / All switch (pool-view.js, Adam 11-20). Then "Reset all overrides" (A6): it clears
 *  typed numbers, bumps and console minutes, never stars (NFL D72), so it is disabled while no row has any, and it asks first (the click in board.js). */
export function chipsHtml({
  players,
  picks,
  byId,
  pickFilter,
  slate,
  view = DEFAULT_POOL_VIEW,
  mode = "",
  late = null,
}) {
  const n = (k) => {
    if (k === "starred") return players.filter((p) => p.starred).length;
    if (k === "locked" && late) return pillLocked(picks.locked, late).length; // every man the Late run holds, one a new pull dropped too
    return picks[k].filter((id) => byId.has(id)).length;
  };
  const nOvr = players.filter(hasResettable).length;
  const chip = (k, label) =>
    `<button data-chip="${k}" class="chip ${k}${pickFilter === k ? " on" : ""}${n(k) ? "" : " zero"}" title="${pickFilter === k ? "Show everyone in this view again" : `Show only ${label.toLowerCase()} players`}">${label} <b>${n(k)}</b></button>`;
  return (
    chip("locked", "Locked") +
    poolSwitchHtml(view, poolCounts(players, picks), mode) +
    chip("starred", "Starred") +
    `<button id="ovReset" class="chip ovr${nOvr ? "" : " zero"}"${nOvr ? ` title="${nOvr} ${nOvr === 1 ? "man has" : "men have"} a projection, ownership or bump typed on the board"` : ` disabled title="Nothing typed on the board to reset"`}>Reset all overrides</button>`
  );
}
