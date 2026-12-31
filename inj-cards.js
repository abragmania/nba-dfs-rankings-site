// The Injuries screen's markup (Adam 2:16-2:34 PM 12-23): pure strings from inj-model.js, drawn by inj-view.js and styled by inj.css. A line that says what tonight holds with the three views beside it
// (Stars, + Starters, All injuries), then one card per game in tip order (the tip, both teams' logos, the line and total as the games strip shows them) with each team's men under its name, each as heavy as
// he is important (inj-model.js weightOf): a Star new or uncertain as a large tile (his picture, his name, a bold status pill with his odds, his tier and injury), a Starter as a medium line, a Star out a
// while as a quieter line, a Starter out a while fainter still, and Role players and Probables as small plain names several to a line. Every man opens his player card (data-dk-id) by
// board.js's one click handler; the team's name opens GM Mode on it (data-card-gm).
import { esc, logo } from "./board-util.js?v=42e9ee19e109";
import { nickname } from "./gm-cards.js?v=42e9ee19e109";
import { ordinal } from "./gm-model.js?v=42e9ee19e109";
import { NEW_OUT_GAMES } from "./inj-model.js?v=42e9ee19e109";
import { whyHtml as tapHtml } from "./foot-notes.js?v=42e9ee19e109";

const PILL = { out: "OUT", doubtful: "DOUBTFUL", probable: "PROBABLE" };
const SHORT = { out: "OUT", doubtful: "D", probable: "P" };
/** The status pill's words: "OUT", "DOUBTFUL", "Q/P 80%" (his odds, as GM Mode and the Player list say them; "Q" when not known), "PROBABLE". Pure. */
export const pillWords = (e) => (e.status === "q" ? (e.odds?.text ?? "Q") : PILL[e.status]);
/** The short tag a small line carries: "OUT", "D", "Q", "P". Pure. */
const tagWords = (e) => (e.status === "q" ? "Q" : SHORT[e.status]);
/** The pill's colour class: Questionable leans as his odds do (q-odds.js oddsLabel), so a Q/D man is orange as in the rest of the app. */
const pillCls = (e) => (e.status === "q" ? `q lean-${esc(e.odds?.lean ?? "questionable")}` : e.status);
/** The hover on a Questionable man's pill or tag: why his odds are what they are (q-odds.js oddsHover); "" for any other man. */
const whyHover = (e) => (e.status === "q" && e.odds?.hover ? ` title="${esc(e.odds.hover)}"` : "");
const TIER = { star: "Star", starter: "Starter", role: "Role" };

/**
 * How long he has been out, said plainly (Adam 3:03 PM 12-23): an Out man "1st game out", "28th game out" (tonight counted); a Questionable or Doubtful man who played his last game "played last
 * game", one who missed it "missed last game", "missed 3 games"; "out all season", "games out not known"; "" for a Probable man. Pure.
 */
export function outAge(e) {
  if (e.status === "probable") return "";
  if (e.missed === null || e.missed === undefined) return "games out not known";
  if (e.playedYet === false) return "out all season";
  if (e.status !== "out")
    return e.missed === 0 ? "played last game" : e.missed === 1 ? "missed last game" : `missed ${e.missed} games`;
  // one way of counting, GM Mode's too (gm-model.js outWords): tonight's game is counted
  return `${ordinal(e.missed + 1)} game out`;
}
/** His line under the name: why and how long ("Knee · new tonight", "Ankle · out 12 games"). Pure. */
export const whyWords = (e) => [e.why?.word, outAge(e)].filter(Boolean).join(" · ");

/** His tier as a small label, its basis in the hover. */
function tierHtml(e) {
  const l = e.league,
    title = l
      ? `${TIER[e.tier]}: ${l.dk_pg.toFixed(1)} DraftKings points a game over this season and the two before (${(l.seasons ?? []).map((s) => (s.dk === null ? "no games" : `${s.dk.toFixed(1)} in ${s.g}`)).join(", ")}), ${ordinal(l.rank)} in the league`
      : `${TIER[e.tier]}: not in the league's season totals, so tiered by his role on the board`;
  return `<span class="ij-tier t-${esc(e.tier)}" title="${esc(title)}">${TIER[e.tier]}</span>`;
}

const open = (e) => `data-dk-id="${esc(e.id)}" tabindex="0" role="button" title="Open ${esc(e.name)}'s card"`;
const face = (e, x) => {
  const src = x.head(e);
  return `<span class="ij-face"><span class="ij-lg">${logo(e.team)}</span>${src ? `<img class="cc-hs" src="${esc(src)}" alt="" decoding="async">` : ""}</span>`;
};
const pill = (e) => `<span class="ij-pill ${pillCls(e)}"${whyHover(e)}>${esc(pillWords(e))}</span>`;
const whyHtml = (e) => (whyWords(e) ? `<span class="ij-why">${esc(whyWords(e))}</span>` : "");

// Kept basic (Adam 2:57 PM 12-23): who he is, his status with the odds, his tier, his injury and how long; no salary, projection or who-gains line. What his sitting moves is only the order.
/** A Star new or uncertain: the large tile, his picture beside his name and pill, his tier and injury under them. */
const bigHtml = (e, x) =>
  `<div class="ij-man ij-big st-${esc(e.status)}" ${open(e)}>${face(e, x)}` +
  `<div class="ij-body"><div class="ij-l1"><b class="ij-nm">${esc(e.name)}</b>${pill(e)}</div><div class="ij-l2">${x.noTier ? "" : tierHtml(e)}${whyHtml(e)}</div></div></div>`;
/** A Starter new or uncertain: one medium line, no picture. */
const midHtml = (e) =>
  `<div class="ij-man ij-mid st-${esc(e.status)}" ${open(e)}>${logo(e.team, "xs")}<b class="ij-nm">${esc(e.name)}</b>${pill(e)}${tierHtml(e)}${whyHtml(e)}</div>`;
/** A man out a while, one step below his tier: a Star's a quiet line, a Starter's fainter still; his status a short muted tag. */
const faintHtml = (e, x) =>
  `<div class="ij-man ij-faint ij-w-${esc(e.weight)} st-${esc(e.status)}" ${open(e)}>${logo(e.team, "xs")}<b class="ij-nm">${esc(e.name)}</b><small class="ij-tag ${pillCls(e)}"${whyHover(e)}>${esc(tagWords(e))}</small>${x.noTier ? "" : tierHtml(e)}${whyHtml(e)}</div>`;
/** Role players and Probables: small plain names several to a line, each with a short muted tag. */
const smallLine = (list) =>
  list.length
    ? `<div class="ij-small">${list.map((e) => `<span class="ij-sm" ${open(e)}>${logo(e.team, "xs")}${esc(e.name)}<small class="ij-tag ${pillCls(e)}"${whyHover(e)}>${esc(tagWords(e))}</small></span>`).join("")}</div>`
    : "";

/** One team's men under its name, heaviest first; "" for a team with nobody to show, whose code the game's head already carries. */
function teamHtml(code, men, x) {
  if (!men.length) return "";
  const of = (w) => men.filter((e) => e.weight === w),
    body =
      of("big")
        .map((e) => bigHtml(e, x))
        .join("") +
      of("mid").map(midHtml).join("") +
      of("long")
        .map((e) => (x.flat ? bigHtml(e, x) : faintHtml(e, x))) // an iPad draws a Star out a while as a full tile too: no card is a stub there
        .join("") +
      of("faint")
        .map((e) => faintHtml(e, x))
        .join("") +
      smallLine(of("small"));
  return (
    `<div class="ij-team" style="--c:${esc(x.colourOf(code).t1)}"><button type="button" class="ij-tm" data-card-gm="${esc(code)}" title="Open the ${esc(nickname(code))} in GM Mode">${logo(code)}<span>${esc(nickname(code))}</span></button>` +
    `<div class="ij-men">${body}</div></div>`
  );
}

/** The game's line as the games strip shows it: "CHA -6.5 · O/U 228.5"; "" with neither. Pure. */
export function lineWords(g) {
  const sp = g.spread,
    spread = typeof sp !== "number" ? null : sp === 0 ? "PK" : g.favourite ? `${g.favourite} ${sp.toFixed(1)}` : null,
    total = typeof g.total === "number" ? `O/U ${g.total.toFixed(1)}` : null;
  return [spread, total].filter(Boolean).join(" · ");
}

/** One game's card. men: { away, home } in order. */
function gameHtml(g, tip, men, x) {
  const line = lineWords(g);
  return (
    `<section class="ij-game"><header><span class="ij-tip">${esc(tip ?? "—")}</span><span class="ij-mu">${logo(g.away)}<b>${esc(g.away)}</b><i>@</i>${logo(g.home)}<b>${esc(g.home)}</b></span>` +
    `${line ? `<span class="ij-line">${esc(line)}</span>` : ""}</header>` +
    `${teamHtml(g.away, men.away, x)}${teamHtml(g.home, men.home, x)}</section>`
  );
}

const VIEW_WORDS = { stars: "Stars", starters: "+ Starters", all: "All injuries" };
const QUIET_WORDS = { stars: "star injuries", starters: "star or starter injuries", all: "injuries" };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** The words at the top: what tonight holds in the view on show. Pure. */
export function headWords(counts, view) {
  if (view === "all")
    return { head: "Every man out or in doubt tonight", sub: "stars large, starters medium, role players small" };
  // the heading counts every Star on screen, the long-out ones too, so the number matches the cards; the line under it splits them
  const long = counts.longStars ?? 0,
    all = counts.stars + long;
  const stars = all ? `${plural(all, "star injury", "star injuries")} tonight` : "No star injuries tonight";
  if (view === "stars")
    return {
      head: stars,
      sub: `${counts.stars} new or uncertain${long ? ` · ${long} out a while` : ""}`, // what counts as new is behind the "i" (ruleWords)
    };
  return {
    head: stars,
    sub: counts.starters
      ? `and ${plural(counts.starters, "starter", "starters")} new or uncertain`
      : "and no starter new or uncertain",
  };
}

/**
 * The whole screen but its foot. sv: inj-model.js slateView's answer; games: [{ g, tip }] in tip order; view: one of inj-model.js VIEWS; x: { colourOf(team) -> { t1 }, head(entry) -> address or null }.
 * A game with nobody to show is left out and counted on the line under the cards; the Stars out a while that the Stars view moves off the cards are one line under that. Pure.
 */
export function screenHtml(sv, games, view, x) {
  x = { ...x, noTier: view === "stars" }; // every man shown is a Star there, so the mark on each says nothing
  const by = new Map();
  for (const e of sv.shown) by.set(e.team, [...(by.get(e.team) ?? []), e]);
  const shown = [],
    quiet = [];
  for (const { g, tip } of games) {
    const men = { away: by.get(g.away) ?? [], home: by.get(g.home) ?? [] };
    if (men.away.length || men.home.length) shown.push(gameHtml(g, tip, men, x));
    else quiet.push([g.away, g.home]);
  }
  const { head, sub } = headWords(sv.counts, view),
    views = `<div class="ij-views" role="group" aria-label="Which injuries">${Object.entries(VIEW_WORDS)
      .map(
        ([v, words]) =>
          `<button type="button" data-inj-view="${v}" class="${v === view ? "on" : ""}" aria-pressed="${v === view}">${words}</button>`,
      )
      .join("")}</div>`;
  return (
    `<div class="ij-head"><div class="ij-say"><b>${esc(head)}</b><span>${esc(sub)}</span>${tapHtml(x.rule ?? "")}</div>${views}</div>` +
    `<div class="ij-grid">${shown.join("")}</div>` +
    (sv.strip.length
      ? `<p class="ij-strip"><b>Stars out a while</b>${sv.strip.map((e) => `<span ${open(e)}>${logo(e.team, "xs")}${esc(e.name)} <small>${esc(e.team)},${esc(outAge(e))}</small></span>`).join("")}</p>`
      : "") +
    (quiet.length
      ? `<p class="ij-quiet"><b>${plural(quiet.length, "game", "games")} with no ${QUIET_WORDS[view] ?? "injuries"}</b> ${quiet.map(([a, h]) => `<span class="ij-qg">${logo(a, "xs")}${esc(a)} @ ${logo(h, "xs")}${esc(h)}</span>`).join("")}</p>`
      : "")
  );
}

/** How the men are tiered and ordered, for the "i" beside the head line (never standing text on the page). cut: the /gm answer's tiers_rule ({ star_rank, min_games }), or null. Pure. */
export function ruleWords(cut = null) {
  const weights = cut?.weights?.length === 3 ? cut.weights.join(":") : null,
    star = cut
      ? `the league's top ${cut.star_rank} by DraftKings points a game over this season and the two before${weights ? `, each season weighted ${weights} (this season first) times its games` : ""}`
      : "the league's top men by DraftKings points a game";
  return `Star: ${star}; Starter: started most of his games; Role: the rest. New or uncertain, shown large: Questionable, Doubtful, or tonight his 1st to ${ordinal(NEW_OUT_GAMES + 1)} game out; from his ${ordinal(NEW_OUT_GAMES + 2)} straight game out he is shown smaller, his absence by then in his teammates' minutes. Within a tier, the man whose sitting moves the most minutes and points to his teammates comes first (the Console's what-if, as GM Mode's Sit).`;
}

/** The foot: what could not be read or listed. lines: the view's own problems. Pure. */
export function footHtml(sv, lines) {
  const more = [...lines];
  if (sv.counts.board.length)
    more.push(`Not in the league's season totals, so tiered by his role on the board: ${sv.counts.board.join(", ")}.`);
  if (sv.counts.unlisted)
    more.push(
      `Not listed: ${sv.counts.unlisted} on G League assignment, sat by the coach, or not yet played this season and not hurt.`,
    );
  return more.length ? `<p class="ij-note">${esc(more.join(" "))}</p>` : "";
}
