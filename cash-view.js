// The Cash ranks view on the Player list (Adam 12:39 PM-1:30 PM 12-07, his go 2:02 PM; the look 2:17 PM; player cards 2:36 PM; by position and the measured score, 3:33-3:41 PM, the lead's pick of
// position columns): a switch, Player list | Cash ranks, above five columns, PG SG SF PF C, each man once (cash-place.js), the optimizer beside it unchanged. The ranks (cash-rank.js) and the notes
// (cash-notes.js) are worked from the board as it stands at every draw, the what-if layer on when it is on (whatif-bar.js); the markup is cash-cards.js. The position chips show one column whole
// (G: PG and SG; F: SF and PF); the team chips, search and salary boxes thin the cards without moving anyone's column or number. A Questionable man is ranked with a Q by his name; Doubtful men are left out and named at the foot (G62).
// The score is each man's share of tonight's near-optimal Cash lineups (question Q90, 12-08), asked of the server only when the board changes (cash-share.js).
import { cashRanks, inPos, leaveOut } from "./cash-rank.js";
import { createShareAsk } from "./cash-share.js";
import { cashContext, cashNotes } from "./cash-notes.js";
import { placeByPosition, COLUMNS } from "./cash-place.js";
import { cardHtml, columnHtml, satHtml, footHtml, locksStripHtml } from "./cash-cards.js";
import { createWhatifBar } from "./whatif-bar.js";
import { filterPlayers } from "./filters.js";
import { createHeads } from "./head-src.js";
import { createOddsClock } from "./q-odds.js";

const TAB_COLUMNS = { ALL: COLUMNS, UTIL: COLUMNS, G: ["PG", "SG"], F: ["SF", "PF"] };
/** The columns a position chip shows, and whether each is shown whole. Pure. */
export const columnsFor = (tab, open) =>
  (TAB_COLUMNS[tab] ?? (COLUMNS.includes(tab) ? [tab] : COLUMNS)).map((k) => ({
    pos: k,
    open: COLUMNS.includes(tab) || open.has(k),
  }));

/**
 * deps: { S (board.js state: players, picks, tab and the filters), api, toast, colourOf, when, inj(id) (his injury ruling as the Player list shows it: board-marks.js), settled(id) (a confirmed start
 * has ended his Questionable tag: board-marks.js), news() (its news state), shown() (the open mode's picks as shown), slate(), pull(), onLayer() (redraw rows and panel) }. Returns { draw(), layer, on() }.
 */
export function createCashView({
  S,
  api,
  toast,
  colourOf,
  when,
  inj,
  settled = () => false,
  news = () => null,
  shown,
  slate,
  pull,
  onLayer,
}) {
  const el = document.getElementById("cashv"),
    sw = document.getElementById("pvsw");
  let on = false,
    pick = null,
    last = new Map(),
    moved = new Set(),
    mark = false;
  const open = new Set(); // the columns he opened with Show all
  const layer = createWhatifBar({
    api,
    el: document.getElementById("wibar"),
    slate,
    pull,
    players: () => S.players,
    toast,
    onChange: (byHim) => {
      mark = byHim === true;
      onLayer();
    },
  }); // cards that moved are marked only after his own click (Adam 2:17 PM 12-07: motion answers his action)
  const injWord = (id) => inj(id)?.word ?? null;
  const share = createShareAsk({ api, slate, onAnswer: () => draw() });
  const oddsClock = createOddsClock(() => draw()); // a Questionable man's odds turn with the clock, so an idle page redraws when his time comes
  const { headOf } = createHeads({ slate, redraw: () => draw() }); // His headshot's address (Adam 11:25 AM 12-08; head-src.js, shared with the Constellation tab)
  el.addEventListener(
    "error",
    (e) => {
      if (e.target?.classList?.contains("cc-hs")) e.target.classList.add("gone");
    },
    true,
  ); // an image that does not load is hidden: his logo under it shows
  function draw() {
    if (!on) {
      oddsClock.set([]);
      holdWidth();
      return;
    }
    if (!S.slate) return;
    const startsFor = new Map(
      layer
        .changes()
        .filter((c) => c.kind === "start")
        .map((c) => [c.id, c.for]),
    ); // a what-if start names whom he starts for (visual QA 12-07, V5)
    const players = layer.players(),
      asked = share.near(players, leaveOut(players, { injOf: injWord }), layer.changes());
    const res = cashRanks(players, {
        injOf: injWord,
        noteOf: (id) => inj(id)?.note ?? null,
        settledOf: settled,
        nowMs: Date.now(),
        near: asked.near,
      }),
      ctx = cashContext(players, S.slate.games, { startsFor }),
      place = placeByPosition(res.rows);
    const sp = shown(),
      lock = new Set(sp.locked),
      ex = new Set(sp.excluded),
      keep = new Set(
        filterPlayers(
          res.rows.map((r) => r.p),
          { ...S, tab: "ALL" },
          sp,
        ).map((p) => p.dk_id),
      );
    moved = new Set(
      mark ? res.rows.filter((r) => last.has(r.p.dk_id) && last.get(r.p.dk_id) !== r.rank).map((r) => r.p.dk_id) : [],
    );
    mark = false;
    last = new Map(res.rows.map((r) => [r.p.dk_id, r.rank]));
    const five = (p) =>
      players
        .filter((q) => q.team === p.team && q.role_tonight === "starter" && q.dk_id !== p.dk_id && !q.whatif?.out)
        .sort((a, b) => Number(inPos(b, p.positions?.[0])) - Number(inPos(a, p.positions?.[0])));
    const x = {
      lock,
      ex,
      colourOf,
      when,
      inj,
      wi: layer.changes(),
      pick,
      moved,
      five,
      n: res.near && !res.near.error ? res.near.n : null,
      head: headOf(asked.near),
      mode: res.mode,
    }; // mode: the cash score setting (cash-score.js); the new score shows on the cards only under "new" or "compare"
    const notesOf = (e) => cashNotes(e.r.p, ctx, injWord, settled),
      card = (e) => cardHtml(e, notesOf(e), x),
      feature = (e) => cardHtml(e, notesOf(e), { ...x, feat: true });
    const cols = columnsFor(S.tab, open)
      .map(({ pos, open: whole }) =>
        columnHtml(pos, place.columns[pos], { keep: (e) => keep.has(e.r.p.dk_id), open: whole, card }),
      )
      .join("");
    const locks = res.rows
      .filter((r) => r.lock && keep.has(r.p.dk_id))
      .map((r) => place.placeOf.get(r.p.dk_id))
      .filter(Boolean); // the Locks strip (Adam 3:56 PM 12-07), best first
    el.innerHTML =
      `${satHtml(players.filter((p) => p.whatif?.out))}${locksStripHtml(locks, feature, { any: res.rows.some((r) => r.lock) || !res.near || Boolean(res.near.error), mode: res.mode })}<div class="cv-cols" style="--cvn:${columnsFor(S.tab, open).length}">${cols}</div>` +
      footHtml(res, {
        problems: layer.problems(),
        report: S.slate.nba_report ?? null,
        news: news(),
        site: Boolean(globalThis.nbadfsSitePull),
        tagLog: S.slate.q_log ?? null,
        unplaced: place.unplaced.length,
        shareError: asked.error,
        noHead: asked.near ? res.rows.filter((r) => !x.head(r.p)).length : 0,
      });
    oddsClock.set(res.rows);
  }
  /** The Player list's column width at its every draw, in rem (G71), held while the ranks show so the optimizer never moves. */
  function holdWidth() {
    // visual QA 12-07, V2: measured unrounded with the old hold cleared; .pool is border-box (board.css * rule), so its box width is what min-width holds
    const pool = el.closest(".pool"),
      root = document.documentElement.style;
    if (!pool) return;
    root.removeProperty("--poolw");
    const w = pool.getBoundingClientRect().width;
    if (w > 0)
      root.setProperty("--poolw", `${w / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)}rem`);
  }
  function setOn(v) {
    if (v && !on) holdWidth();
    on = v;
    pick = null;
    document.body.classList.toggle("cash-on", on);
    el.hidden = !on;
    for (const b of sw.querySelectorAll("[data-pv]")) {
      b.classList.toggle("on", (b.dataset.pv === "cash") === on);
      b.setAttribute("aria-pressed", String((b.dataset.pv === "cash") === on));
    }
    draw();
  }
  sw.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pv]");
    if (b) setOn(b.dataset.pv === "cash");
  });
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-wiout],[data-wistart],[data-wipick],[data-wicancel],[data-cvall]");
    if (!t) return;
    const d = t.dataset,
      started = d.wistart ? layer.changes().find((c) => c.kind === "start" && c.id === d.wistart) : null;
    if (d.cvall) {
      if (open.has(d.cvall)) open.delete(d.cvall);
      else open.add(d.cvall);
      draw();
    } else if (d.wiout) layer.toggleOut(d.wiout);
    else if (started)
      layer.start(started.id, started.for); // a second click on a what-if start takes it off
    else if (d.wistart) {
      pick = pick === d.wistart ? null : d.wistart;
      draw();
    } else if (d.wipick) {
      pick = null;
      layer.start(d.wipick, d.for);
    } else if (d.wicancel) {
      pick = null;
      draw();
    }
  });
  return { draw, layer, on: () => on };
}
