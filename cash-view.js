// The Cash ranks view on the Player list (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM; the look 2:17 PM; player cards, 2:36 PM): a switch, Player list | Cash ranks, above the grid; the
// optimizer beside it unchanged. The ranks (cash-rank.js) and the notes (cash-notes.js) are worked from the board as it stands at every draw, the what-if layer on when it is on (whatif-bar.js).
// Every card is one fixed size in an even grid: rank, name, team line, a figure strip, at most two lines of notes (the full note on hover or focus, and in his player panel), and a footer with
// If out, If start and the Player list's own lock and exclude buttons (data-lock, data-excl: board.js's one click handler, the open mode's picks). The night's locks come first in their own
// row. Questionable and Doubtful men are left out and named at the foot (G62), with the lock's definition and the men not ranked (G64: the foot, never the main view).
import { esc, money, logo, ICON, statusBadge } from "./board-util.js";
import { isNum } from "./figures.js";
import { cashRanks, inPos, LOCK_WORDS, MIN_MINUTES, RISK_PULL } from "./cash-rank.js";
import { cashContext, cashNotes } from "./cash-notes.js";
import { createWhatifBar } from "./whatif-bar.js";
import { filterPlayers } from "./filters.js";

const f1 = (v) => (isNum(v) ? v.toFixed(1) : "—"), f2 = (v) => (isNum(v) ? v.toFixed(2) : "—");
/** A note's parts as html: injured names carry the colour (Out red, Questionable soft amber); a caution only its marker and word (never colour alone), the clause plain. */
const partHtml = (x) => (x.tone === "caution" ? `<b class="t-caution"><i class="cc-mk" aria-hidden="true">▲</i>${esc(x.t.trim())}</b> ` : x.tone ? `<b class="t-${x.tone}">${esc(x.t)}</b>` : esc(x.t));
const noteHtml = (n) => `<span class="cc-n">${n.parts.map(partHtml).join("")}</span>`;
const noteText = (notes) => notes.map((n) => n.parts.map((x) => x.t).join("")).join("; ");
const fig = (label, v, title) => `<div class="cc-f"${title ? ` title="${esc(title)}"` : ""}><small>${label}</small><b>${v}</b></div>`;

/** One card. x: { lock, ex (Sets), colourOf, when, inj(id), wi (the layer's changes), pick (the id whose If start list is open), moved (Set), rankOf(r), five(p) }. Pure. */
export function cardHtml(r, notes, x) {
  const p = r.p, id = esc(p.dk_id), c = x.colourOf(p.team), lk = x.lock.has(p.dk_id), ex = x.ex.has(p.dk_id);
  const outOn = x.wi.some((w) => w.kind === "out" && w.id === String(p.dk_id)), startOn = x.wi.some((w) => w.kind === "start" && w.id === String(p.dk_id));
  const start = p.role_tonight === "starter" && !startOn ? "" : `<button class="wi-b${startOn ? " on" : ""}" data-wistart="${id}" aria-pressed="${startOn}" aria-expanded="${x.pick === String(p.dk_id)}" title="${startOn ? "Take this what-if off" : "What if he starts: pick whom he starts for"}">If start</button>`;
  // Adam 3:00 PM 12-07: his position a clear chip beside his name (the board's .pos chip) with his salary; the matchup and tip the quieter line below
  const line = `${esc(p.team)} ${esc(p.oppText ?? "")}${p.tip ? `<span class="cc-sp"></span>${esc(x.when(p.tip) ?? "")}` : ""}`;
  const text = noteText(notes);
  return `<article class="cc${r.lock ? " lock" : ""}${lk ? " locked" : ""}${ex ? " excl" : ""}${x.moved.has(p.dk_id) ? " moved" : ""}" data-row="${id}" style="--t1:${c.t1};--t2:${c.t2}">`
    + `<div class="cc-h"><span class="cc-rk" title="Rank ${r.rank} of the night">${x.rankOf(r)}</span>${logo(p.team)}<button class="name" data-dk-id="${id}" title="${esc(p.name)}">${esc(p.name)}</button><span class="pos cc-pos">${esc((p.positions ?? []).join("/") || "—")}</span><span class="cc-sal">${Number.isInteger(p.salary) ? money(p.salary) : "—"}</span>${statusBadge(p, x.inj(p.dk_id))}${r.lock ? `<span class="cc-lock" title="${esc("A lock tonight: starts, steady minutes, and a cash score clear of the night's 8th best")}">Lock</span>` : ""}</div>`
    + `<div class="cc-l2">${line}</div>`
    + `<div class="cc-figs">${fig("Proj", f1(p.projection))}${fig("Value", f2(p.value))}${fig("Min", f1(p.minutes))}${fig("Comb%", isNum(p.proj_own) ? p.proj_own.toFixed(1) : "—", "Comb%: the board's projected ownership")}</div>`
    + `<div class="cc-notes">${notes.length ? `<div class="cc-nt" tabindex="0" title="${esc(text)}">${notes.map(noteHtml).join("<span class=\"cc-sep\">; </span>")}</div>` : ""}</div>`
    + `<div class="cc-ft"><button class="wi-b${outOn ? " on" : ""}" data-wiout="${id}" aria-pressed="${outOn}" title="${outOn ? "Take this what-if off" : "What if he sits: his team's minutes and projections rework, a what-if only"}">If out</button>${start}<span class="grow"></span>`
    + `<span class="ctl"><button class="lk${lk ? " on" : ""}" data-lock="${id}" title="Lock (the open mode's)" aria-label="Lock ${esc(p.name)}">${ICON.lock}</button><button class="ex${ex ? " on" : ""}" data-excl="${id}" title="Exclude (the open mode's)" aria-label="Exclude ${esc(p.name)}">${ICON.x}</button></span></div>`
    + (x.pick === String(p.dk_id) ? pickHtml(p, x.five(p)) : "") + `</article>`;
}

/** The If start list over the card's foot: his team's five as the board has them, his own positions first; Cancel. */
function pickHtml(p, five) {
  const men = five.map((q) => `<button class="wi-b" data-wipick="${esc(p.dk_id)}" data-for="${esc(q.dk_id)}">${esc(q.name)} <small>${esc((q.positions ?? []).join("/"))}</small></button>`).join("");
  return `<div class="cc-pick" role="group" aria-label="${esc(p.name)} starts for"><span class="cc-pickq">Starts for</span>${men || `<span class="cc-n">no five on the board for ${esc(p.team)}</span>`}<button class="wi-b ghost" data-wicancel="1">Cancel</button></div>`;
}

/** A man the what-if sits: a card of the same size, so the grid stays even, with his If out to take it off. */
const satHtml = (p, colourOf) => `<article class="cc sat" data-row="${esc(p.dk_id)}" style="--t1:${colourOf(p.team).t1}"><div class="cc-h"><span class="cc-rk">—</span>${logo(p.team)}<span class="name">${esc(p.name)}</span></div><div class="cc-l2">${esc(p.team)} ${esc(p.oppText ?? "")}</div><div class="cc-figs"></div><div class="cc-notes"><div class="cc-nt">Sits in your what-if</div></div><div class="cc-ft"><button class="wi-b on" data-wiout="${esc(p.dk_id)}" aria-pressed="true" title="Take this what-if off">If out</button></div></article>`;

const men = (n) => `${n} m${n === 1 ? "an" : "en"}`;
/** Where the Questionable and Doubtful words came from, and what could not be read (G62; code review 12-07, R1): lines for the foot and the record at lock. report: the slate's nba_report;
 *  news: the Player list's news state ({ failed, stale, why, ageMin } or null); site: the public site, which cannot read the report itself. Pure. */
export function sourceLines(report, news, { site = false } = {}) {
  const out = [];
  if (!report) out.push(site ? "The public site cannot read the NBA injury report, and this slate was published without its Questionables, so none is left out by it." : "The NBA injury report's Questionables were not read with this board, so none is left out by it.");
  else if (!report.read) out.push(`NBA injury report not read (${report.why ?? "no reason given"}), so no man is left out as its Questionable.`);
  else if (report.q_unmatched) out.push(`${report.q_unmatched} Questionable row${report.q_unmatched === 1 ? "" : "s"} on the NBA injury report match${report.q_unmatched === 1 ? "es" : ""} no man on the board: ${(report.q_unmatched_names ?? []).join(", ")}.`);
  if (news?.failed) out.push(`Lineup news could not be read (${news.why ?? "no reason given"}), so no man is left out by its Questionable or Doubtful.`);
  else if (news?.stale) out.push(`Lineup news is ${Number.isFinite(news.ageMin) ? `${news.ageMin} minutes` : "too"} old to use, so no man is left out by its Questionable or Doubtful.`);
  return out;
}

/** The foot's lines (G64): the lock's definition, the score in one line, who is left out and why, every man not ranked, and each read that failed. Pure. */
export function footHtml(res, { inputsErr = null, problems = [], report = null, news = null, site = false } = {}) {
  const by = (why) => res.left.filter((l) => l.why === why);
  const named = (why, label) => (by(why).length ? `<div>${esc(label)}: ${by(why).map((l) => `${esc(l.name)} (${esc(l.team)}, ${esc(l.src)})`).join(", ")}</div>` : "");
  const line = (cls, t) => `<div${cls ? ` class="${cls}"` : ""}>${esc(t)}</div>`;
  return `<div class="cv-foot">${line("", LOCK_WORDS)}${line("", `Rank: his value weighed by his bust risk (value x (1 - ${RISK_PULL} x risk); risk from starting, his minutes' steadiness over his last 10 games and a minutes limit, measured on 22 cash nights).`)}`
    + `${named("Questionable", "Questionable, left out")}${named("Doubtful", "Doubtful, left out")}${named("a figure missing", "Not ranked, a figure missing")}`
    + `${res.under ? line("", `${men(res.under)} projected under ${MIN_MINUTES} minutes not ranked.`) : ""}${res.unknownPlay ? line("", `${men(res.unknownPlay)} not ranked: whether they play is not known.`) : ""}`
    + `${res.steadyUnknown ? line("", `${men(res.steadyUnknown)} scored with steadiness unknown (under 5 of the team's last 10 games on record).`) : ""}`
    + `${sourceLines(report, news, { site }).map((t) => line("bad", t)).join("")}${inputsErr ? line("bad", `Steadiness not read (${inputsErr}): every man is scored as steadiness unknown.`) : ""}${problems.length ? line("bad", `What-if not worked: ${problems.join("; ")}`) : ""}</div>`;
}

/**
 * deps: { S (board.js state: players, picks, tab and the filters), api, toast, colourOf, when, inj(id) (his injury ruling as the Player list shows it: board-marks.js), shown() (the open mode's picks
 * as shown), slate(), pull(), onLayer() (redraw rows and panel) }. Returns { draw(), layer, on() }.
 */
export function createCashView({ S, api, toast, colourOf, when, inj, news = () => null, shown, slate, pull, onLayer }) {
  const el = document.getElementById("cashv"), sw = document.getElementById("pvsw");
  let on = false, pick = null, last = new Map(), moved = new Set(), mark = false;
  const layer = createWhatifBar({ api, el: document.getElementById("wibar"), slate, pull, players: () => S.players, toast, onChange: (byHim) => { mark = byHim === true; onLayer(); } }); // rows that moved are marked only after his own click (Adam 2:17 PM 12-07: motion answers his action)
  const injWord = (id) => inj(id)?.word ?? null;
  function draw() {
    if (!on) { holdWidth(); return; }
    if (!S.slate) return;
    if (!layer.inputs() && !layer.inputsErr()) { layer.load(); el.innerHTML = `<div class="nores">Reading each man's last 10 games for the cash ranks…</div>`; return; } // ranked once steadiness is read (or its failure said), never ranked twice in front of him
    const startsFor = new Map(layer.changes().filter((c) => c.kind === "start").map((c) => [c.id, c.for])); // a what-if start names whom he starts for (visual QA 12-07, V5)
    const players = layer.players(), res = cashRanks(players, { inputs: layer.inputs(), injOf: injWord }), ctx = cashContext(players, S.slate.games, { startsFor });
    const sp = shown(), lock = new Set(sp.locked), ex = new Set(sp.excluded), keep = new Set(filterPlayers(res.rows.map((r) => r.p), { ...S, tab: "ALL" }, sp).map((p) => p.dk_id));
    const rows = res.rows.filter((r) => keep.has(r.p.dk_id) && inPos(r.p, S.tab)), posRank = new Map(rows.map((r, i) => [r, i + 1]));
    moved = new Set(mark ? rows.filter((r) => last.has(r.p.dk_id) && last.get(r.p.dk_id) !== r.rank).map((r) => r.p.dk_id) : []); mark = false;
    last = new Map(res.rows.map((r) => [r.p.dk_id, r.rank]));
    const five = (p) => players.filter((q) => q.team === p.team && q.role_tonight === "starter" && q.dk_id !== p.dk_id && !q.whatif?.out).sort((a, b) => Number(inPos(b, p.positions?.[0])) - Number(inPos(a, p.positions?.[0])));
    const x = { lock, ex, colourOf, when, inj, wi: layer.changes(), pick, moved, five, rankOf: (r) => (S.tab === "ALL" ? r.rank : posRank.get(r)) };
    const cards = (list) => list.map((r) => cardHtml(r, cashNotes(r.p, ctx, injWord), x)).join("");
    const sat = players.filter((p) => p.whatif?.out).map((p) => satHtml(p, colourOf)).join("");
    const locks = rows.filter((r) => r.lock), rest = rows.filter((r) => !r.lock);
    el.innerHTML = `<div class="cc-grid">${cards(locks)}${cards(rest)}${sat}</div>${rows.length || sat ? "" : `<div class="nores">No ranked players match.</div>`}${footHtml(res, { inputsErr: layer.inputsErr(), problems: layer.problems(), report: S.slate.nba_report ?? null, news: news(), site: Boolean(globalThis.nbadfsSitePull) })}`;
  }
  /** The Player list's column width at its every draw, in rem (G71), held while the ranks show so the optimizer never moves. */
  function holdWidth() { // visual QA 12-07, V2: measured unrounded with the old hold cleared; .pool is border-box (board.css * rule), so its box width is what min-width holds
    const pool = el.closest(".pool"), root = document.documentElement.style;
    if (!pool) return;
    root.removeProperty("--poolw");
    const w = pool.getBoundingClientRect().width;
    if (w > 0) root.setProperty("--poolw", `${w / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)}rem`);
  }
  function setOn(v) {
    if (v && !on) holdWidth();
    on = v; pick = null;
    document.body.classList.toggle("cash-on", on); el.hidden = !on;
    for (const b of sw.querySelectorAll("[data-pv]")) { b.classList.toggle("on", (b.dataset.pv === "cash") === on); b.setAttribute("aria-pressed", String((b.dataset.pv === "cash") === on)); }
    draw();
  }
  sw.addEventListener("click", (e) => { const b = e.target.closest("[data-pv]"); if (b) setOn(b.dataset.pv === "cash"); });
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-wiout],[data-wistart],[data-wipick],[data-wicancel]");
    if (!t) return;
    const d = t.dataset, started = d.wistart ? layer.changes().find((c) => c.kind === "start" && c.id === d.wistart) : null;
    if (d.wiout) layer.toggleOut(d.wiout);
    else if (started) layer.start(started.id, started.for); // a second click on a what-if start takes it off
    else if (d.wistart) { pick = pick === d.wistart ? null : d.wistart; draw(); }
    else if (d.wipick) { pick = null; layer.start(d.wipick, d.for); }
    else if (d.wicancel) { pick = null; draw(); }
  });
  return { draw, layer, on: () => on };
}
