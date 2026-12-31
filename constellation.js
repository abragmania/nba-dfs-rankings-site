// The Constellation tab (Adam 2:50 PM 12-11, direction D; reworked 3:15 PM: the constellation is always the screen): a cash lineup built by hand as eight stars, the app's interactive optimizer where he makes the picks.
// An open star shows its four best men as small planets; a click zooms the view onto that star and its ranked options fan out around it in rings (best closest and brightest, sized by cash score); hovering a planet
// floats his detail card and his team's strip beside it; the planet's + locks him (he flies into the star, the view zooms back out, the path draws); his name or face opens the player card. The list view (a
// sortable table) is a small secondary toggle. The rail keeps the lineup, the running totals and the optimizer's own finishes (the Cash optimizer with the locked men hand-picked: POST /optimize handPicks, no second
// optimizer). At the start the middle holds Top plays tonight as planets. The order is the cash ranks' (cash-rank.js: the share of the near-optimal lineups), never raw projection. A man who does not fit is a dim grey planet in his ranked place
// with why: over by $X, no spot left for a C, or both (constellation-math.js). Wiring follows the Log tab (log-tab.js); Save writes the lineup the way the Lineups tab does (POST /lineups).
import { SLOTS, SALARY_CAP } from "./slots.js?v=8192947a615c";
import { cashRanks, leaveOut } from "./cash-rank.js?v=8192947a615c";
import { createShareAsk } from "./cash-share.js?v=8192947a615c";
import { createHeads } from "./head-src.js?v=8192947a615c";
import { createOddsClock } from "./q-odds.js?v=8192947a615c";
import { withWhatif } from "./build-progress.js?v=8192947a615c";
import { changeWords } from "./whatif-layer.js?v=8192947a615c";
import { esc } from "./board-util.js?v=8192947a615c";
import { fitList } from "./fit-names.js?v=8192947a615c";
import { buildRows, bigOuts, teamSituation } from "./constellation-rows.js?v=8192947a615c";
import {
  EMPTY,
  applyFinish,
  lineupProblem,
  fitFor,
  lockMan,
  makeFiller,
  totalsOf,
  openOf,
  shapeOf,
  menOf,
  finishRequest,
  pickFinishes,
  FINISHES,
  spreadBoxes,
  sortRows,
  tierPool,
  parseCols,
  shownCols,
  toggleCol,
  stepCol,
  defaultCols,
  LIST_COLUMNS,
  colOf,
  fitsSlot,
} from "./constellation-math.js?v=8192947a615c";
import {
  planetInner,
  previewInner,
  detailHtml,
  teamStripHtml,
  rowInner,
  headHtml,
  colPickerHtml,
  starInner,
  railRow,
  finishInner,
  reasonsHtml,
  lastName,
  K,
  leftText,
} from "./constellation-view.js?v=8192947a615c";
import { keyed, tween, pulse, flyFrom, reduced } from "./constellation-dom.js?v=8192947a615c";

const POS = {
  PG: [12.5, 18],
  SG: [37.5, 18],
  SF: [62.5, 18],
  PF: [87.5, 18],
  C: [87.5, 82],
  G: [62.5, 82],
  F: [37.5, 82],
  UTIL: [12.5, 82],
};
const TOP_ROW = new Set(["PG", "SG", "SF", "PF"]);
const PD = [2.8, 2.5],
  PCOL = [
    ["#fff3c4", "#ffb000", 1.8],
    ["#ffd98a", "#c98a00", 1],
    ["#d9b46a", "#8a6212", 0.5],
    ["#bfa070", "#6a4e12", 0.3],
  ],
  PX = [-3, 3],
  PY = { top: [6.9, 7.5], bottom: [9, 9.6] }; // under a top star, over a bottom one (further: the preview's name stands between it and the star's face)
// the fan: rings of planets around the focused star, best first from the top, clockwise (rem; rx wider than ry, the stage being wide)
const RING = {
    1: { rx: 10, ry: 6.3, w: "CORE" },
    2: { rx: 21.5, ry: 13, w: "STRONG" },
    3: { rx: 30, ry: 17.5, w: "FALLBACK" },
  },
  FALLBACK_SHOWN = 12; // Core inner, Strong middle, Fallback outer (collapsed to a +N more until asked for)
const TCOL = { 1: ["#fff3c4", "#ffb000", 2.4], 2: ["#ffd98a", "#c98a00", 1], 3: ["#bfa070", "#6a4e12", 0.3] },
  TSIZE = { 1: [3.6, 0.8], 2: [2.8, 0.4], 3: [2.0, 0.2] }; // tier -> [c1, c2, glow], [min size rem, span]
const ringAt = (n, R, k, off = 0.5) => {
  const a = ((-90 + (360 / n) * (k + off)) * Math.PI) / 180;
  return [R.rx * Math.cos(a), R.ry * Math.sin(a)];
}; // n planets evenly round a ring, none at the top where its label sits
/** The room a fanned planet takes (rem) from its circle's centre: the circle and its tier word above; the name on two lines, the salary, the reasons he does not fit and "if sits" below. */
const planetBox = (x, y, d, r, fit) => {
  const reasons = fit.ok && !fit.noSpot ? 0 : (fit.noSpot ? 1 : 0) + (fit.over > 0 ? 1 : 0),
    longest = Math.max(...r.p.name.split(/\s+(.*)/).map((w) => w.length));
  return {
    x,
    y,
    hw: Math.max(d / 2 + 1.6, (longest * 0.46 + 1.3) / 2, fit.noSpot ? 4.4 : 0), // the + reaches past the circle's side
    up: d / 2 + 1.4,
    down: d / 2 + 4.3 + 1.1 * reasons + (r.q ? 1.2 : 0),
  };
};
const TOP_N = [8, 8, 8, 8]; // Top plays tonight: Core and Strong only, at most 8, gone from four slots filled
const SORTS = [
  ["cash", "Cash score"],
  ["tier", "Tier"],
  ["proj", "Projection"],
  ["val", "Value"],
  ["sal", "Salary"],
  ["min", "Minutes"],
  ["own", "Ownership"],
  ["total", "Game total"],
  ["def", "Opponent defense"],
];
const PREF = "nbaboard.constellation",
  COLS = "nbaboard.constellation.cols",
  WORK = (slate) => `nbaboard.constellation.work.${slate}`;
const SHELL = `<div class="cv"><div class="cv-main"><div class="cv-bar"><h1>LINEUP <span>CONSTELLATION</span></h1><span class="cv-sub">Cash, DraftKings classic, $50,000</span>
<span class="cv-fbar" hidden><b class="big"></b><span class="fsub"></span><span class="cv-seg" role="group" aria-label="Planets or list"><button data-cvview="planets">Planets</button><button data-cvview="list">List</button></span><button class="cv-btn sm" data-cvmore hidden></button><button class="cv-btn sm" data-cvclose>Back to the stars (Esc)</button></span></div>
<div class="cv-stage"><svg class="cv-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${SLOTS.map(
  (s, i) => {
    const [x1, y1] = POS[s],
      [x2, y2] = POS[SLOTS[(i + 1) % 8]],
      a = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
    return `<line class="base" ${a}/><line class="ghost" ${a}/><line class="solid" ${a}/>`;
  },
).join("")}</svg>
${SLOTS.map((s) => `<div class="cv-sys" data-sys="${s}" style="--x:${POS[s][0]}%;--y:${POS[s][1]}%"><div class="cv-rings" data-rings="${s}"></div><div class="cv-orbit" data-orbit="${s}"></div><div class="cv-fan" data-fan="${s}"></div><div class="cv-star" data-cvstar="${s}" role="button" tabindex="0"></div></div>`).join("")}
<div class="cv-top"><div class="cv-toph"><h2>Top plays tonight</h2><button class="cv-btn sm" data-cvlocks hidden>Start from locks</button><span class="cv-topn"></span></div><span class="cv-tlab c">CORE</span><span class="cv-tlab s">STRONG</span><div class="cv-topg"></div></div><div class="cv-detail" aria-hidden="true"></div></div></div>
<aside class="cv-rail"><div class="cv-rh"><h2>Your lineup</h2><button class="cv-btn sm" data-cvreset>Reset</button></div><div class="cv-ll">${SLOTS.map((s) => `<div class="cv-lr" data-rrow="${s}" role="button" tabindex="0"></div>`).join("")}</div>
<div class="cv-side"><div class="cv-sum"><div><b data-t="proj">0.0</b>proj</div><div><b data-t="left">$50.0K</b>left</div><div><b data-t="val">—</b>avg value</div><div><b data-t="n">0/8</b>filled</div></div><div class="cv-wi" hidden></div><div class="cv-shape"></div><div class="cv-acts"><button class="cv-btn" data-cvfill disabled>Fill in this finish</button><button class="cv-btn go" data-cvsave disabled>Save lineup</button></div><div class="cv-hov"></div></div>
<h2 class="cv-fh">Suggested finishes</h2><div class="cv-fin"></div><div class="cv-finnote"></div><div class="cv-foot"></div></aside>
<div class="cv-panel" aria-hidden="true"><div class="cv-scrim" data-cvclose></div><div class="cv-pbox" role="dialog" aria-label="The ranked list"><div class="ph"><span class="big"></span><span class="sub"></span><span class="sp"></span>
<label class="cv-sortsel">Sort <select data-cvsortsel>${SORTS.map(([k, w]) => `<option value="${k}">${w}</option>`).join("")}</select></label><button class="cv-btn sm" data-cvdir title="Reverse the order"></button>
<span class="colsw cv-colsw"><button class="cv-btn sm" data-cvcols aria-expanded="false">Columns</button><div class="colpop cv-colpop" hidden></div></span><span class="cv-seg" role="group" aria-label="Planets or list"><button data-cvview="planets">Planets</button><button data-cvview="list">List</button></span><button class="cv-btn sm" data-cvclose>Close (Esc)</button></div>
<div class="lv"><table><thead></thead><tbody></tbody></table></div><div class="cv-pfoot"></div></div></div></div>`;

/**
 * deps: { el, api, toast, tryStore, layer (this tab's own what-if layer: whatif-page.js; its players() is the board with the sitters on), slate() (name), games() (the slate's games), pull() (the pull key), mark(id) (board-marks.js
 * of), settled(id) (a confirmed start has ended his Questionable tag), colourOf(team), when(tip), reloadSaved() (the Lineups tab reads the saved list again), onToggle(open) }. Returns { toggle(open?), close(), isOn(), draw(), setSlate(name), refresh() }.
 */
export function createConstellation(deps) {
  const { el, api, toast, tryStore } = deps;
  el.innerHTML = SHELL;
  const $ = (s) => el.querySelector(s),
    $$ = (s) => [...el.querySelectorAll(s)];
  const pref = (() => {
    try {
      return JSON.parse(tryStore(() => localStorage.getItem(PREF)) ?? "{}") ?? {};
    } catch {
      return {};
    }
  })();
  const st = {
    on: false,
    slate: null,
    slots: EMPTY(),
    focus: null,
    view: pref.view === "list" ? "list" : "planets",
    sort: {
      key: SORTS.some(([k]) => k === pref.sort?.key) ? pref.sort.key : "cash",
      dir: pref.sort?.dir === "asc" ? "asc" : "desc",
    },
    cols: parseCols(tryStore(() => localStorage.getItem(COLS))),
    inputs: null,
    outs: null,
    outsKey: null,
    outsErr: null,
    fin: null,
    finKey: null,
    cg: 0,
    more: false,
    hover: null,
    hovFin: new Map(),
    note: null,
    saving: false,
    prev: new Set(),
  };
  const share = createShareAsk({ api, slate: () => deps.slate(), onAnswer: () => draw() }),
    { headOf } = createHeads({ slate: () => deps.slate(), redraw: () => draw() }),
    oddsClock = createOddsClock(() => draw()); // a Questionable man's odds turn with the clock (cash-view.js's rule)
  let M = null,
    drawTimer = 0;
  const savePref = () => tryStore(() => localStorage.setItem(PREF, JSON.stringify({ view: st.view, sort: st.sort })));
  const saveWork = () =>
    tryStore(() =>
      st.slots.some(Boolean)
        ? localStorage.setItem(WORK(st.slate), JSON.stringify(st.slots))
        : localStorage.removeItem(WORK(st.slate)),
    );
  /** The ids this tab's what-if has sitting ("out") or playing ("in"). */
  const idsOn = (kind) =>
    new Set(
      deps.layer
        .changes()
        .filter((c) => c.kind === kind)
        .map((c) => c.id),
    );
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

  /** Everything a draw needs, from the board as it stands now (cheap: the ranks are worked at every draw, as the Cash ranks view does; the share is asked only when its inputs change). */
  function model() {
    const players = deps.layer.players(),
      ins = idsOn("in"),
      markOf = (id) => (ins.has(String(id)) ? null : deps.mark(id)), // a man of If he plays is in: his Out or Doubtful word and chip are the real night's
      injOf = (id) => markOf(id)?.inj?.word ?? null;
    const asked = share.near(players, leaveOut(players, { injOf }), deps.layer.changes()),
      tags = {
        noteOf: (id) => markOf(id)?.inj?.note ?? null,
        settledOf: deps.settled ?? (() => false),
        nowMs: Date.now(),
      },
      res = cashRanks(players, { injOf, ...tags, near: asked.near });
    oddsClock.set(res.rows);
    const outs = ins.size && st.inputs ? bigOuts(st.inputs, ins) : st.outs;
    const m = buildRows({ players, res, games: deps.games(), outs, mark: markOf, when: deps.when, ...tags }),
      head = headOf(asked.near);
    const pmap = new Map(m.rows.map((r) => [r.id, r.p])),
      scores = m.rows.map((r) => r.v.cash).filter((v) => v !== null);
    return {
      ...m,
      res,
      asked,
      pmap,
      head,
      src: (r) => head(r.p),
      sc: scores.length ? { lo: Math.min(...scores), hi: Math.max(...scores) } : null,
      filler: makeFiller(
        m.rows.map((r) => r.p),
        new Set(st.slots.filter(Boolean)),
      ),
    };
  }
  const fit = (x, r, slot = null) => fitFor({ slots: st.slots, byId: x.pmap, man: r.p, slot, filler: x.filler });
  const rowOf = (x, id) => x.byId.get(id) ?? null;
  /** A planet's size by his cash score, lo to hi over the night (a man with no score the smallest): min..min+span rem. */
  const sizeOf = (x, r, min, span) =>
    min + span * (r.v.cash === null || !x.sc ? 0.1 : (r.v.cash - x.sc.lo) / (x.sc.hi - x.sc.lo || 1));
  const narrow = () => typeof matchMedia === "function" && matchMedia("(max-width:1100px)").matches; // the stage is not drawn there (constellation.css)
  /** Tier of each man of a pool (cash order): cash scores, or his projection while the ranks are being worked out; sets r.tier for the list's column. */
  const tierOf = (pool) => {
    const any = pool.some((r) => r.v.cash !== null),
      t = tierPool(pool.map((r) => (any ? r.v.cash : r.v.proj))),
      m = new Map();
    pool.forEach((r, i) => {
      m.set(r.id, t[i]);
      r.tier = t[i];
      r.v.tier = t[i];
    });
    return m;
  };

  /** With one slot left the cash ranks must not decide: the best use of the last slot is the most points he can still afford, so the fan, the preview and the list go by projection. */
  const lastSlot = () => openOf(st.slots).length === 1;
  /** The men who fit slot s, highest projection first (a man with no projection last). */
  const lastRanked = (x, rows, s) =>
    sortRows(
      rows.filter((r) => fit(x, r, s).ok),
      "proj",
      "desc",
    );
  /** The sort the list really shows: projection while one slot is open unless he picked another sort on that last slot (st.pickedLast, kept apart and never saved), else his own. */
  const shownSort = () => (lastSlot() ? (st.pickedLast ?? { key: "proj", dir: "desc" }) : st.sort);
  /** His pick of a sort: on the last slot it holds there alone, so his own sort is back with the next open slot. */
  const pickSort = (next) => {
    if (lastSlot()) st.pickedLast = next;
    else {
      st.sort = next;
      savePref();
    }
  };
  /** A planet's size by projection within a pool (the last slot), min..min+span rem; a man with no projection the smallest. */
  const sizeByProj = (ranked, r, min, span) => {
    const vals = ranked.map((c) => c.v.proj).filter(Number.isFinite),
      lo = Math.min(...vals),
      hi = Math.max(...vals);
    return min + span * (Number.isFinite(r.v.proj) ? (r.v.proj - lo) / (hi - lo || 1) : 0.1);
  };

  function draw() {
    if (!st.on || !deps.slate()) return;
    cancelAnimationFrame(drawTimer);
    drawTimer = requestAnimationFrame(render);
  }

  /** The stage and the rail reach the bottom of the screen (visual QA 12-11, item 8): measured from where they start, in rem. */
  function fitHeight() {
    const cv = $(".cv");
    if (narrow()) {
      cv.style.height = "";
      return;
    }
    const rem = remPx(),
      h = (innerHeight - cv.getBoundingClientRect().top - 0.9 * rem) / rem;
    cv.style.height = `${Math.max(42, h).toFixed(2)}rem`;
  }
  function render() {
    if (!st.on || !deps.slate()) return;
    fitHeight();
    const x = (M = model());
    if (st.checked !== st.slate) {
      // a remembered lineup is used only if it is still a legal one on this board (distinct men, each where he can play, within the cap)
      st.checked = st.slate;
      const bad = lineupProblem(st.slots, x.pmap, { partial: true });
      if (bad && st.slots.some(Boolean)) {
        st.slots = EMPTY();
        st.note = `Your remembered lineup was not used: ${bad}.`;
        saveWork();
      }
    }
    if (!x.rows.length) {
      $(".cv-foot").textContent = "No men on this slate yet.";
      return;
    }
    const gone = st.slots.filter((id) => id && !x.byId.has(id)).length;
    if (gone) {
      st.slots = st.slots.map((id) => (id && !x.byId.has(id) ? null : id));
      st.note = `${gone} man${gone === 1 ? "" : "s"} left your lineup: no longer playable tonight (Out or off the board).`;
      saveWork();
    }
    if (st.focus && st.slots[SLOTS.indexOf(st.focus)]) st.focus = null; // the focused star was filled (a finish filled in): back to the stars
    const t = totalsOf(st.slots, x.pmap);
    if (t.n === 8) st.hover = null;
    const fin = ghostFinish(),
      ghost = st.focus || !fin || !st.cgPicked ? null : fin; // a finish's names show on the stars and in the rail only once he has picked that finish (3:30 PM 12-11: nobody twice on screen)
    if (!lastSlot()) st.pickedLast = null; // his pick on the last slot holds only until the number of open slots changes
    renderFocusBar(x); // first too: an open star's bar is taller than the title's, and the fan is laid out in the stage it leaves
    renderStage(x, t, ghost);
    renderTop(x, t);
    scheduleFinishes(x, t); // before the rail draws: the finishes shown are always for the lineup on show (code review 12-11, item 1)
    renderRail(x, t, ghost);
    renderFocusBar(x);
    renderPanel(x, t);
    renderHover(x, t);
  }

  // ---- the stage: stars, planets, the fan, the path ----
  function renderStage(x, t, ghost) {
    const lit = new Set(st.slots.filter(Boolean)),
      eligible = (s) => x.rows.filter((r) => !lit.has(r.id) && fitsSlot(r.p, s)),
      planets = st.focus && st.view === "planets" && !narrow();
    $(".cv-stage").classList.toggle("focus", Boolean(st.focus));
    $(".cv-stage").classList.toggle("fan", Boolean(planets));
    // Once Top plays has gone (4 slots filled) each open star shows two men, every man once, at the first open star that takes him and he fits (visual QA 12-11, item 2)
    const plan = new Map();
    if (!st.focus && !TOP_N[t.n]) {
      const open = openOf(st.slots);
      for (const s of open) plan.set(s, []);
      for (const c of open.length === 1 ? sortRows(x.rows, "proj", "desc") : x.rows) {
        if (lit.has(c.id)) continue;
        const s = open.find((o) => plan.get(o).length < 2 && fitsSlot(c.p, o) && fit(x, c, o).ok);
        if (s) plan.get(s).push(c);
        if (open.every((o) => plan.get(o).length >= 2)) break;
      }
    }
    SLOTS.forEach((s, i) => {
      const id = st.slots[i],
        r = id ? rowOf(x, id) : null,
        star = $(`[data-cvstar="${s}"]`),
        g = ghost?.seat[i] ? ghost.men.find((m) => m.dk_id === ghost.seat[i]) : null,
        sys = $(`[data-sys="${s}"]`);
      sys.classList.toggle("foc", s === st.focus);
      const html = starInner(s, r, r ? 0 : eligible(s).length, g, r ? x.src(r) : null);
      if (star._h !== html) {
        star.innerHTML = html;
        star._h = html;
      }
      star.classList.toggle("full", Boolean(r));
      star.classList.toggle("ghosted", !r && Boolean(g));
      star.setAttribute(
        "aria-label",
        r ? `${s}: ${r.p.name}. Click to release him.` : `${s}: open. Click to fan out the men for this slot.`,
      );
      const prev = [],
        fan = [];
      if (!r && plan.get(s)) {
        const top = TOP_ROW.has(s); // toward the middle of the stage, where there is room: outward they ran off a 947 high window
        plan.get(s).forEach((c, k) => {
          const [c1, c2, gl] = PCOL[k];
          prev.push({
            key: `${s}:${c.id}`,
            inner: previewInner(c, k, x.src(c)),
            cls: c.tag ? "lit" : "",
            style: `left:${PX[k]}rem;top:${top ? PY.top[k] : -PY.bottom[k]}rem;--d:${PD[k]}rem;--c1:${c1};--c2:${c2};--g:${gl}rem;--k:${k}`,
            attrs: { "data-pfocus": s, "data-pl": c.id },
            rs: "",
          });
        });
      }
      let rings = "";
      if (!r && planets && s === st.focus) {
        const pool = eligible(s),
          last = lastSlot(),
          ranked = last ? lastRanked(x, pool, s) : null,
          tiers = last ? null : tierOf(pool),
          fits = new Map(pool.map((c) => [c.id, fit(x, c, s)]));
        // Core (greyed too: the stud he is missing) inner; Strong who fit middle; everyone else (Fallback and Strong who do not fit) collapsed, outer when asked for
        // The last slot: only men who fit, by projection: first 3 inner, next 5 middle, the rest behind "more"
        const core = last ? ranked.slice(0, 3) : pool.filter((c) => tiers.get(c.id) === 1),
          strong = last ? ranked.slice(3, 8) : pool.filter((c) => tiers.get(c.id) === 2 && fits.get(c.id).ok),
          rest = last
            ? ranked.slice(8)
            : pool.filter((c) => tiers.get(c.id) === 3 || (tiers.get(c.id) === 2 && !fits.get(c.id).ok));
        st.moreN = rest.length;
        // the rings are drawn to the stage: in from the sides where it is narrow, a little taller where it has the height
        const stage = $(".cv-stage"),
          halfW = stage.clientWidth / remPx() / 2,
          halfH = stage.clientHeight / remPx() / 2,
          kx = Math.min(1, (halfW - 4.2) / RING[3].rx),
          ky = Math.min(1.15, (halfH - 6) / RING[3].ry),
          R = (tier) => ({ rx: RING[tier].rx * kx, ry: RING[tier].ry * ky }),
          seats = [];
        const put = (list, tier, k0 = 0) =>
          list.forEach((c, k) => {
            const [px, py] = ringAt(list.length, R(tier), k, tier === 2 ? 0.25 : 0.5), // Strong is staggered a quarter step from Core: no two planets or labels meet at the bottom (visual QA 12-11, item 3)
              d = last
                ? sizeByProj(ranked, c, TSIZE[tier][0], TSIZE[tier][1])
                : sizeOf(x, c, TSIZE[tier][0], TSIZE[tier][1]);
            seats.push({ c, tier, d, k: (k + k0) % 5, box: planetBox(px, py, d, c, fits.get(c.id)) });
          });
        put(core, 1);
        put(strong, 2);
        const shown = st.more ? rest.slice(0, FALLBACK_SHOWN) : [];
        put(shown, 3);
        // no two planets' room may meet, nor the open star's in the middle, nor a ring's word at its top
        const word = (tier, n) => (n ? [{ x: 0, y: -R(tier).ry, hw: tier === 3 ? 3.8 : 2.4, up: 0.6, down: 0.6 }] : []),
          placed = spreadBoxes(
            seats.map((q) => q.box),
            {
              halfW: halfW - 0.3,
              halfH: halfH - 0.3,
              fixed: [
                { x: 0, y: 0, hw: 4.1, up: 4.1, down: 4.1 },
                ...word(1, core.length),
                ...word(2, strong.length),
                ...word(3, shown.length),
              ],
            },
          );
        seats.forEach(({ c, tier, d, k }, i) => {
          const { x: px, y: py } = placed[i],
            [c1, c2, gl] = TCOL[tier],
            f = fits.get(c.id);
          fan.push({
            key: `${s}:${c.id}`,
            inner: planetInner(c, x.src(c), d, last ? 0 : tier), // Core and Strong are the cash ranks' words: not on the last slot's men, who go by projection
            cls: `${f.ok ? "" : "off"}${c.tag ? " lit" : ""} t${tier} b${tier === 3 ? 2 : 0}`.trim(),
            rs: reasonsHtml(f),
            style: `left:${px.toFixed(2)}rem;top:${py.toFixed(2)}rem;--dx:${px.toFixed(2)}rem;--dy:${py.toFixed(2)}rem;--c1:${c1};--c2:${c2};--g:${gl}rem;--k:${k}`,
            attrs: { "data-pl": c.id, "data-slot": s },
          });
        });
        const ring = (tier, n, text) =>
          n
            ? `<div class="cv-ring t${tier}" style="left:${-R(tier).rx}rem;top:${-R(tier).ry}rem;width:${2 * R(tier).rx}rem;height:${2 * R(tier).ry}rem"><span>${text}</span></div>`
            : "";
        rings =
          ring(1, core.length, last ? "MOST POINTS" : "CORE") +
          ring(2, strong.length, last ? "NEXT" : "STRONG") +
          ring(3, shown.length, `FALLBACK${rest.length - shown.length ? ` · +${rest.length - shown.length}` : ""}`);
      }
      const rbox = $(`[data-rings="${s}"]`);
      if (rbox._h !== rings) {
        rbox.innerHTML = rings;
        rbox._h = rings;
      }
      keyed($(`[data-orbit="${s}"]`), prev, { base: "cv-pl", glide: false });
      keyed($(`[data-fan="${s}"]`), fan, { base: "cv-pl big", glide: false });
    });
    const filled = (i) => st.slots[i] != null,
      has = (i) => filled(i) || Boolean(ghost?.seat[i]);
    $$(".cv-lines > .solid").forEach((ln, i) => ln.classList.toggle("on", filled(i) && filled((i + 1) % 8)));
    $$(".cv-lines > .ghost").forEach((ln, i) =>
      ln.classList.toggle("on", Boolean(ghost) && has(i) && has((i + 1) % 8) && !(filled(i) && filled((i + 1) % 8))),
    );
    if (!st.landing)
      for (const s of SLOTS) if (st.slots[SLOTS.indexOf(s)] && !st.prev.has(s)) pulse($(`[data-cvstar="${s}"]`)); // a star just filled pulses (a locked man's own star pulses when he lands); its new path draws itself by the line's own transition
    st.landing = false;
    st.prev = new Set(SLOTS.filter((s, i) => st.slots[i]));
  }

  // ---- Top plays tonight: planets in the open middle ----
  function renderTop(x, t) {
    const n = TOP_N[t.n] ?? 0,
      box = $(".cv-top"),
      items = [],
      lit = new Set(st.slots.filter(Boolean)),
      pool = x.rows.filter((r) => !lit.has(r.id)),
      tiers = tierOf(pool);
    box.classList.toggle("gone", n === 0 || Boolean(st.focus));
    // Core and Strong tonight, those that fit, at most 8, grouped by tier: Core in the middle row, Strong under it
    const rowOf2 = (tier) => (n ? pool.filter((r) => tiers.get(r.id) === tier && fit(x, r).ok) : []);
    const core = rowOf2(1),
      strong = rowOf2(2).slice(0, Math.max(0, n - core.length));
    box.classList.toggle("nostrong", !strong.length);
    box.classList.toggle("nocore", !core.length);
    if (n && !core.length && !strong.length) box.classList.add("gone"); // no Top play fits what is left: no heading over an empty middle
    const lay = (list, tier, py) =>
      list.forEach((r, j) => {
        const px = (j - (list.length - 1) / 2) * (tier === 1 ? 11 : 9.6),
          [c1, c2, gl] = TCOL[tier],
          d = sizeOf(x, r, tier === 1 ? 3.0 : 2.3, tier === 1 ? 0.6 : 0.5);
        items.push({
          key: `top:${r.id}`,
          inner: planetInner(r, x.src(r), d),
          cls: `${r.lock ? "lock" : ""} t${tier}`.trim(),
          style: `left:${px.toFixed(2)}rem;top:${py}rem;--dx:0rem;--dy:0rem;--c1:${c1};--c2:${c2};--g:${gl}rem;--k:${j % 5}`,
          attrs: { "data-pl": r.id },
          rs: "",
        });
      });
    lay(core, 1, -4.2);
    lay(strong, 2, 3.8); // the names are two lines
    // --ts: how much larger or smaller the group is drawn so it fills the stage it has and stays inside it (its planets, their names and the word at their left); the two words beside it move out with it
    const stage = $(".cv-stage"),
      half = stage.clientWidth / remPx() / 2,
      reach = Math.max((core.length - 1) * 5.5, (strong.length - 1) * 4.8, 0);
    if (half > 0)
      box.style.setProperty(
        "--ts",
        Math.min(
          stage.clientHeight / remPx() >= 46 ? 1.2 : 1,
          (half - 4.1) / (reach + 3.4),
          (half - 0.3) / (reach + 4),
        ).toFixed(3),
      );
    $(".cv-tlab.c").style.left = `calc(50% + ${(-(core.length - 1) / 2) * 11 - 3.4}rem * var(--ts, 1))`;
    $(".cv-tlab.s").style.left = `calc(50% + ${(-(strong.length - 1) / 2) * 9.6 - 2.8}rem * var(--ts, 1))`;
    keyed($(".cv-topg"), items, { base: "cv-pl big", glide: false });
    const locks = x.locks.map((id) => rowOf(x, id)).filter(Boolean),
      lb = $("[data-cvlocks]");
    lb.hidden = !(t.n === 0 && locks.length);
    lb.textContent = `Start from locks (${locks.length})`;
    $(".cv-topn").textContent =
      x.res.near && !x.res.near.error
        ? ""
        : x.asked.error
          ? "cash ranks unavailable: order is by projection"
          : "cash ranks being worked out";
  }

  // ---- the rail ----
  function renderRail(x, t, ghost) {
    const firstOpen = st.slots.findIndex((id) => !id);
    SLOTS.forEach((s, i) => {
      const id = st.slots[i],
        r = id ? rowOf(x, id) : null,
        g = !r && ghost?.seat[i] ? ghost.men.find((m) => m.dk_id === ghost.seat[i]) : null,
        n = $(`[data-rrow="${s}"]`),
        html = railRow(s, r, t.avgOpen, g, i !== firstOpen);
      if (n._h !== html) {
        n.innerHTML = html;
        n._h = html;
      }
      n.classList.toggle("f", Boolean(r));
    });
    fitList($(".cv-ll")); // a phone's row is narrow: every name in one shorter form where one does not fit, never cut
    tween($('[data-t="proj"]'), t.proj, (v) => v.toFixed(1));
    tween($('[data-t="left"]'), t.left, leftText);
    tween($('[data-t="val"]'), t.value, (v) => v.toFixed(2));
    $('[data-t="val"]').parentElement.hidden = t.value == null; // no man in, no value: the figure is left out, never a dash
    $('[data-t="left"]').classList.toggle("bad", t.left < 0);
    $('[data-t="n"]').textContent = `${t.n}/8`;
    renderScenario();
    const shape = shapeOf(menOf(st.slots, x.pmap));
    $(".cv-shape").textContent =
      t.n < 2 ? "" : `Shape: ${shape}${shape === "mixed" ? " (not yet stars and scrubs, not balanced)" : ""}`;
    const sk = st.slots.join("."),
      fresh = st.fin?.data?.for === sk,
      fins = t.n === 8 || !fresh ? [] : st.fin.data.top;
    st.cg = Math.min(st.cg, Math.max(0, fins.length - 1));
    // the Cash optimizer ranks its finishes by his Build on setting: said where the ranking shows, as floor and points can disagree
    $(".cv-fh").textContent = deps.buildOn() === "floor" ? "Suggested finishes, ranked by floor" : "Suggested finishes";
    keyed(
      $(".cv-fin"),
      fins.map((f, i) => ({
        key: `${sk}:${f.kind}`,
        inner: finishInner(f, (id) => rowOf(x, id) ?? { p: f.men.find((m) => m.dk_id === id) }),
        cls: i === st.cg ? "on" : "",
        attrs: { "data-cvfin": i },
      })),
      { base: "cv-sg" },
    );
    $(".cv-finnote").textContent =
      t.n === 8
        ? "Lineup full."
        : st.fin?.err
          ? `Finishes unavailable: ${st.fin.err}`
          : !fins.length && fresh && !st.fin?.busy
            ? noneWords(st.fin.data, x)
            : !fins.length
              ? "Working out finishes…"
              : st.fin?.busy
                ? "Updating finishes…"
                : "";
    $("[data-cvfill]").disabled = !(fins.length && t.n < 8 && !st.fin?.busy);
    const sv = $("[data-cvsave]");
    sv.disabled = t.n !== 8 || t.left < 0 || st.saving;
    sv.textContent = st.saving ? "Saving…" : "Save lineup";
    const foot = [
      st.note,
      ...deps.layer.problems(),
      x.unlisted.unknown ? `${x.unlisted.unknown} not listed: whether they play is not known` : null,
      x.unlisted.noFigure ? `${x.unlisted.noFigure} not listed: no projection or salary` : null,
      st.outsErr ? `Teammate-out tags and team strips unavailable: ${st.outsErr}` : null,
    ].filter(Boolean);
    $(".cv-foot").textContent = foot.join(" · ");
  }
  /** The what-ifs on, in the rail (Adam 3:18 PM 12-11): this tab's own layer (whatif-page.js), temporary and never saved; each has its own clear button. */
  const nameOfId = (id) => deps.layer.players().find((p) => String(p.dk_id) === String(id))?.name ?? id;
  function renderScenario() {
    const ch = deps.layer.changes(),
      box = $(".cv-wi"),
      words = changeWords(ch, (id) => lastName(nameOfId(id)));
    box.hidden = !ch.length;
    const html = ch.length
      ? `<b>What-if on</b><small>temporary, never saved</small>${ch.map((c, i) => `<span class="cv-wic">${esc(words[i])}<button data-wiclear="${i}" aria-label="Clear ${esc(words[i])}" title="Clear this what-if">×</button></span>`).join("")}`
      : "";
    if (box._h !== html) {
      box.innerHTML = html;
      box._h = html;
    }
  }
  /** Why there is no finish to show, with the optimizer's own note when it gave none back, never a flat "none fit" (code review 12-11, item 2). */
  const noneWords = (d, x) => {
    if (!d.came) return d.note ?? "The optimizer gave no lineup around these men.";
    const held = st.slots
      .map((id, i) => (id ? `${x.pmap.get(id)?.name ?? id} at ${SLOTS[i]}` : null))
      .filter(Boolean)
      .join(", ");
    return `${d.came} came back; none can be seated with ${held} where you put them.`;
  };
  const ghostFinish = () => {
    const f = st.fin?.data;
    if (!f || f.for !== st.slots.join(".")) return null;
    return f.top[Math.min(st.cg, f.top.length - 1)] ?? null;
  };

  // ---- focus: the bar above the stage, and the secondary list ----
  function renderFocusBar(x) {
    const bar = $(".cv-fbar"),
      s = st.focus;
    bar.hidden = !s;
    $(".cv-sub").hidden = Boolean(s);
    if (!s) return;
    const lit = new Set(st.slots.filter(Boolean)),
      n = x.rows.filter((r) => !lit.has(r.id) && fitsSlot(r.p, s)).length;
    bar.querySelector(".big").textContent = s;
    bar.querySelector(".fsub").textContent =
      `${n} men by ${lastSlot() ? "projection" : "cash score"} · greyed men no longer fit the cap or a slot`;
    for (const b of $$("[data-cvview]")) b.classList.toggle("on", b.dataset.cvview === st.view);
    const mb = $("[data-cvmore]");
    mb.hidden = !(st.view === "planets" && st.moreN > 0 && !narrow());
    mb.textContent = st.more ? "Hide the fallback men" : `+${st.moreN} more (Fallback)`;
  }
  function renderPanel(x, t) {
    const p = $(".cv-panel"),
      slot = st.focus && (st.view === "list" || narrow()) ? st.focus : null; // on a phone or iPad the list is the sheet that opens
    p.classList.toggle("open", Boolean(slot));
    p.setAttribute("aria-hidden", String(!slot));
    if (!slot) return;
    const lit = new Set(st.slots.filter(Boolean)),
      eligibleRows = x.rows.filter((r) => !lit.has(r.id) && fitsSlot(r.p, slot));
    const sort = shownSort();
    let pool;
    tierOf(eligibleRows); // the tier column is the cash ranks' word on every slot, the last one included
    if (lastSlot()) {
      const ranked = lastRanked(x, eligibleRows, slot),
        out = eligibleRows.filter((r) => !ranked.includes(r));
      // his own pick wins; by default projection with the men who do not fit after all who do
      pool = st.pickedLast ? sortRows(eligibleRows, sort.key, sort.dir) : [...ranked, ...sortRows(out, "proj", "desc")];
    } else {
      pool = sortRows(eligibleRows, sort.key, sort.dir);
    }
    const fits = new Map(pool.map((r) => [r.id, fit(x, r, slot)])),
      open = openOf(st.slots),
      most = SALARY_CAP - t.salary - (x.filler.fill(open.filter((s) => s !== slot)) ?? 0);
    $(".ph .big").textContent = slot;
    $(".ph .sub").innerHTML =
      `<b>${pool.length}</b> men by ${SORTS.find(([k]) => k === sort.key)[1].toLowerCase()} · most you can spend here <b>${K(Math.max(0, most))}</b> · ${K(t.avgOpen)} average per open slot`;
    $("[data-cvsortsel]").value = sort.key;
    $("[data-cvdir]").textContent = sort.dir === "desc" ? "High to low" : "Low to high";
    const keys = shownCols(st.cols),
      th = $(".cv-pbox thead"),
      h = headHtml(keys, sort);
    if (th._h !== h) {
      th.innerHTML = h;
      th._h = h;
    }
    keyed(
      $(".cv-pbox tbody"),
      pool.map((r) => ({
        key: `${slot}:${r.id}`,
        inner: rowInner(r, keys, x.src(r)),
        cls: `${fits.get(r.id).ok ? "" : "off"}${r.tag ? " lit" : ""}`.trim(),
        rs: reasonsHtml(fits.get(r.id)),
        attrs: { "data-pick": r.id, "data-slot": slot },
      })),
      { tag: "tr", base: "cv-lr2", enter: "" },
    );
    $(".cv-pfoot").textContent =
      `${pool.filter((r) => !fits.get(r.id).ok).length} greyed: they no longer fit the cap or a slot`;
  }

  // ---- the floating detail card (a hovered planet), with his team's strip ----
  function showDetail(node) {
    const x = M,
      r = x && rowOf(x, node.dataset.pl),
      box = $(".cv-detail");
    if (!r) return;
    const strip = teamStripHtml(
      r.p.team,
      teamSituation(r.p.team, {
        inputs: st.inputs,
        rows: x.rows,
        sits: new Set([...idsOn("out")].map(nameOfId)),
        ins: idsOn("in"),
        players: deps.layer.players(),
      }),
      x.src,
    );
    const why = reasonsHtml(fit(x, r, node.dataset.slot ?? null));
    box.innerHTML = (why ? `<div class="dw">${why}</div>` : "") + detailHtml(r, x.src, strip);
    const sr = $(".cv-stage").getBoundingClientRect(),
      pr = node.querySelector(".cv-pc")?.getBoundingClientRect() ?? node.getBoundingClientRect(),
      w = box.offsetWidth,
      h = box.offsetHeight,
      rem = remPx(),
      mid = pr.left + pr.width / 2;
    let left, top;
    if (node.closest(".cv-topg")) {
      left = mid < sr.left + sr.width / 2 ? sr.width - w - 0.8 * rem : 0.8 * rem;
      top = 0.8 * rem;
    } // Top plays: the empty top corner on the far side
    else {
      // a fanned planet: outward from the rings, beyond his + button, never over the Core and Strong planets
      let side = mid >= sr.left + sr.width / 2 ? 1 : -1;
      const room = (sd) => (sd > 0 ? sr.right - pr.right : pr.left - sr.left);
      if (room(side) < w + 2.8 * rem) side = -side;
      left = side > 0 ? pr.right - sr.left + 2.8 * rem : pr.left - sr.left - w - 1 * rem;
      top = pr.top - sr.top - h * 0.3;
    }
    left = Math.max(6, Math.min(sr.width - w - 6, left));
    top = Math.max(6, Math.min(sr.height - h - 6, top));
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.classList.add("show");
    box.setAttribute("aria-hidden", "false");
  }
  let hideTimer = 0;
  const hideDetail = () => {
    clearTimeout(hideTimer);
    const b = $(".cv-detail");
    b.classList.remove("show");
    b.setAttribute("aria-hidden", "true");
  };
  const hideSoon = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideDetail, 220);
  }; // the pointer may cross the gap to the card (its If he sits button)

  // ---- the optimizer: finishes and the hover preview, one search at a time, the finishes first ----
  const queue = { fin: null, hov: null, busy: false };
  async function pump() {
    if (queue.busy) return;
    const kind = queue.fin ? "fin" : queue.hov ? "hov" : null;
    if (!kind) return;
    const job = queue[kind];
    queue[kind] = null;
    queue.busy = true;
    try {
      await job();
    } finally {
      queue.busy = false;
      pump();
    }
  }
  const optimize = (slots, count) =>
    api(`/api/slate/${encodeURIComponent(deps.slate())}/optimize`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(withWhatif(finishRequest(slots, count, deps.buildOn()), deps.layer.changes())),
    });
  let finTimer = 0;
  function scheduleFinishes(x, t) {
    const key = JSON.stringify([deps.slate(), st.slots, deps.pull(), deps.layer.changes(), deps.buildOn()]);
    if (t.n === 8) {
      st.fin = null;
      st.finKey = key;
      return;
    }
    if (key === st.finKey) return;
    st.finKey = key;
    st.fin = { ...(st.fin ?? {}), busy: true, err: null };
    clearTimeout(finTimer);
    finTimer = setTimeout(
      () => {
        queue.fin = async () => {
          if (st.finKey !== key) return;
          const slots = [...st.slots],
            byId = M?.pmap ?? new Map();
          try {
            const out = await optimize(slots, FINISHES);
            if (st.finKey !== key) return;
            st.fin = {
              busy: false,
              err: null,
              data: { ...pickFinishes(out.lineups, { slots, byId }), note: out.note ?? null },
            };
            st.cg = 0;
          } catch (e) {
            if (st.finKey !== key) return;
            st.fin = {
              busy: false,
              err: e.code === "BUSY" ? "a build is running; finishes come back when it ends" : e.message,
            };
          }
          draw();
        };
        pump();
      },
      reduced() ? 0 : 220,
    );
  }
  let hovTimer = 0;
  /** A hover preview is kept for the board it was made on, this tab's what-if and the Build on setting included. */
  const hovKey = (next) => JSON.stringify([deps.slate(), next, deps.pull(), deps.layer.changes(), deps.buildOn()]);
  function hoverOn(id, slot) {
    if (st.hover?.id === id && st.hover?.slot === slot) return;
    st.hover = { id, slot };
    clearTimeout(hovTimer);
    if (M) renderHover(M, totalsOf(st.slots, M.pmap));
    hovTimer = setTimeout(() => {
      const x = M,
        r = x && rowOf(x, id),
        next = r && lockMan({ slots: st.slots, byId: x.pmap, man: r.p, slot });
      if (!next || openOf(next).length === 0) return;
      const key = hovKey(next);
      if (st.hovFin.has(key)) return renderHover(x, totalsOf(st.slots, x.pmap));
      queue.hov = async () => {
        if (st.hover?.id !== id || key !== hovKey(next)) return;
        try {
          const out = await optimize(next, 1),
            l = out.lineups?.[0];
          if (l)
            st.hovFin.set(key, {
              total: l.projection,
              left: SALARY_CAP - l.salary,
              men: l.slots.filter((m) => !next.includes(m.dk_id)).map((m) => m.name),
            });
          if (st.hovFin.size > 60) st.hovFin.delete(st.hovFin.keys().next().value);
        } catch {
          /* a hover preview that cannot be made is simply not shown; the finishes say why they cannot */
        }
        if (M) renderHover(M, totalsOf(st.slots, M.pmap));
      };
      pump();
    }, 260);
  }
  function renderHover(x, t) {
    const box = $(".cv-hov"),
      h = st.hover,
      r = h && rowOf(x, h.id);
    const tap = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;
    if (openOf(st.slots).length === 0) {
      box.innerHTML = `<small>Lineup full: save it, or release a man to change it.</small>`;
      return;
    }
    if (!r || st.slots.includes(r.id)) {
      // below 1100px the map is not drawn (Adam 12-11), so there is no man to tap: the open slot opens his list
      box.innerHTML = narrow()
        ? `<small>Tap an open slot to pick a man for it.</small>`
        : `<small>${tap ? "Tap a man" : "Hover a man"} to see the best way to finish the lineup with him.</small>`;
      return;
    }
    const next = lockMan({ slots: st.slots, byId: x.pmap, man: r.p, slot: h.slot }),
      f = next && st.hovFin.get(hovKey(next));
    const left = t.left - r.p.salary,
      nOpen = openOf(st.slots).length - 1;
    box.innerHTML = `<div class="t"><b>If you take ${r.p.name.split(" ").slice(-1)[0]}${h.slot ? ` at ${h.slot}` : ""}</b><span class="num">${f ? `${f.total.toFixed(1)} pts` : `${(t.proj + r.p.projection).toFixed(1)} so far`}</span></div><div class="pk">${
      f
        ? `best finish: ${f.men
            .slice(0, 4)
            .map((n) => n.split(" ").slice(-1)[0])
            .join(", ")}${f.men.length > 4 ? "…" : ""}`
        : next && nOpen
          ? "working out his best finish…"
          : next
            ? "the lineup would be full"
            : ""
    }</div><small>${K(left)} left after him${nOpen > 0 ? ` · ${K(left / nOpen)} a slot` : ""}</small>`;
  }

  // ---- actions ----
  /** Locks man id: slot (the star he is wanted in) or null (his best open seat). src: the planet or row he flies from. The view zooms back out as he flies, so he lands on the star's home place. */
  function lock(id, slot, src) {
    const x = M,
      r = x && rowOf(x, id);
    if (!r) return;
    const f = fit(x, r, slot);
    if (!f.ok)
      return toast(
        `${r.p.name}: ${[f.noSpot, f.over > 0 ? `over by $${Math.round(f.over).toLocaleString("en-US")}` : null].filter(Boolean).join(", ")}`,
        "err",
      );
    const land = flyFrom(src);
    st.slots = f.slots;
    st.focus = null;
    st.cg = 0;
    st.cgPicked = false;
    st.hover = null;
    st.note = null;
    st.landing = true;
    saveWork();
    hideDetail();
    render();
    const s = SLOTS[f.slots.indexOf(id)],
      sr = $(".cv-stage").getBoundingClientRect(),
      w = 6.2 * remPx();
    land(
      $(`[data-cvstar="${s}"]`),
      sr.width
        ? {
            left: sr.left + (sr.width * POS[s][0]) / 100 - w / 2,
            top: sr.top + (sr.height * POS[s][1]) / 100 - w / 2,
            width: w,
            height: w,
          }
        : null,
    );
  }
  function release(slot) {
    const i = SLOTS.indexOf(slot);
    if (st.slots[i] == null) return;
    st.slots = st.slots.map((v, k) => (k === i ? null : v));
    st.cg = 0;
    st.cgPicked = false;
    st.note = null;
    saveWork();
    render();
  }
  function startFromLocks() {
    const x = M;
    let slots = EMPTY();
    for (const id of x.locks) {
      const r = rowOf(x, id),
        f =
          r &&
          fitFor({
            slots,
            byId: x.pmap,
            man: r.p,
            filler: makeFiller(
              x.rows.map((q) => q.p),
              new Set(slots.filter(Boolean)),
            ),
          });
      if (f?.ok) slots = f.slots;
    }
    st.slots = slots;
    st.focus = null;
    saveWork();
    render();
  }
  function fill() {
    const f = ghostFinish();
    if (!f) return;
    const done = applyFinish(f, st.slots, M?.pmap ?? new Map()); // checked again here: 8 different men, every locked man in, each where he can play, within the cap
    if (done.error) {
      toast(`Not filled: ${done.error}`, "err");
      return;
    }
    st.slots = done.slots;
    st.cg = 0;
    st.focus = null;
    saveWork();
    render();
  }
  async function save() {
    if (st.saving) return;
    st.saving = true;
    render();
    try {
      await api(`/api/slate/${encodeURIComponent(deps.slate())}/lineups`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slots: st.slots, mode: "Cash" }),
      });
      deps.reloadSaved();
      const ch = deps.layer.changes();
      toast(
        `Saved: a Cash lineup, now in Lineups and Entries${ch.length ? ` (made with the what-if on: ${changeWords(ch, (id) => nameOfId(id)).join(", ")}; the saved lineup does not carry it)` : ""}`,
      );
    } catch (e) {
      toast(`Could not save the lineup: ${e.message}`, "err");
    }
    st.saving = false;
    render();
  }
  function colsChanged(next) {
    st.cols = next;
    tryStore(() => localStorage.setItem(COLS, JSON.stringify(next)));
    const pop = $(".cv-colpop");
    pop.innerHTML = colPickerHtml(
      st.cols,
      st.cols.order.map((k) => ({ ...colOf(k), key: k })),
    );
    $(".cv-pbox thead")._h = null;
    draw();
  }
  function focusOn(slot) {
    st.focus = st.focus === slot ? null : slot;
    st.more = false;
    st.hover = null;
    hideDetail();
    render();
  }

  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-dk-id]")) return; // a name or a face opens his player card: board.js's one handler
    const t = e.target.closest(
      "[data-wiout],[data-wiin],[data-wiclear],[data-cvlock],[data-pfocus],[data-pick],[data-cvstar],[data-rrow],[data-cvfin],[data-cvmore],[data-cvfill],[data-cvsave],[data-cvreset],[data-cvlocks],[data-cvview],[data-cvsort],[data-cvdir],[data-cvcols],[data-cvtick],[data-cvstep],[data-cvcolreset],[data-cvclose]",
    );
    if (!t) {
      if (e.target.classList.contains("cv-stage") && st.focus) focusOn(st.focus);
      return;
    }
    const d = t.dataset;
    if (d.wiout) {
      deps.layer.toggleOut(d.wiout);
      return;
    } // the board re-runs on this tab and every planet moves to its new place
    if (d.wiin) {
      deps.layer.toggleIn(d.wiin);
      hideDetail(); // the card was drawn on the board before the click; the next hover draws it on this one
      return;
    }
    if (d.wiclear !== undefined) {
      const c = deps.layer.changes()[Number(d.wiclear)];
      if (c) deps.layer.toggleOut(c.id);
      return;
    }
    if (d.cvlock !== undefined) lock(d.cvlock, t.closest("[data-slot]")?.dataset.slot ?? null, t.closest(".cv-pl,tr"));
    else if (d.pick !== undefined)
      lock(d.pick, d.slot ?? null, t); // a list row: a click anywhere else on it locks him too
    else if (d.pfocus) focusOn(d.pfocus);
    else if (d.cvstar || d.rrow) {
      const s = d.cvstar ?? d.rrow;
      if (st.slots[SLOTS.indexOf(s)]) release(s);
      else focusOn(s);
    } else if (d.cvfin !== undefined) {
      st.cg = Number(d.cvfin);
      st.cgPicked = true;
      draw();
    } else if (t.matches("[data-cvmore]")) {
      st.more = !st.more;
      hideDetail();
      draw();
    } else if (t.matches("[data-cvfill]")) fill();
    else if (t.matches("[data-cvsave]")) save();
    else if (t.matches("[data-cvreset]")) {
      st.slots = EMPTY();
      st.focus = null;
      st.cg = 0;
      st.cgPicked = false;
      st.note = null;
      st.hover = null;
      saveWork();
      hideDetail();
      render();
    } else if (t.matches("[data-cvlocks]")) startFromLocks();
    else if (d.cvview) {
      st.view = d.cvview;
      savePref();
      hideDetail();
      draw();
    } else if (d.cvsort) {
      const cur = shownSort(); // a press reverses the sort on show, which on the last slot may be the projection default
      pickSort({
        key: d.cvsort,
        dir:
          cur.key === d.cvsort
            ? cur.dir === "desc"
              ? "asc"
              : "desc"
            : (colOf(LIST_COLUMNS.find((c) => c.sort === d.cvsort)?.key)?.first ?? "desc"),
      });
      draw();
    } else if (t.matches("[data-cvdir]")) {
      const cur = shownSort();
      pickSort({ ...cur, dir: cur.dir === "desc" ? "asc" : "desc" });
      draw();
    } else if (t.matches("[data-cvcols]")) {
      const pop = $(".cv-colpop");
      pop.hidden = !pop.hidden;
      t.setAttribute("aria-expanded", String(!pop.hidden));
      if (!pop.hidden) colsChanged(st.cols);
    } else if (d.cvtick) colsChanged(toggleCol(st.cols, d.cvtick));
    else if (d.cvstep) colsChanged(stepCol(st.cols, d.cvstep, Number(d.d)));
    else if (t.matches("[data-cvcolreset]")) colsChanged(defaultCols());
    else if (t.matches("[data-cvclose]")) {
      st.focus = null;
      hideDetail();
      render();
    }
  });
  el.addEventListener("change", (e) => {
    if (e.target.matches("[data-cvsortsel]")) {
      pickSort({ key: e.target.value, dir: e.target.value === "sal" ? "asc" : "desc" });
      draw();
    } else if (e.target.matches("[data-cvtick]")) colsChanged(toggleCol(st.cols, e.target.dataset.cvtick));
  });
  el.addEventListener("mouseover", (e) => {
    const n = e.target.closest(".cv-pl[data-pl]"),
      row = e.target.closest("tr[data-pick]");
    if (n) {
      clearTimeout(hideTimer);
      const box = $(".cv-detail");
      if (!(box._id === n.dataset.pl && box.classList.contains("show"))) {
        showDetail(n);
        box._id = n.dataset.pl;
      }
      hoverOn(n.dataset.pl, n.dataset.slot ?? null);
    } else if (row) hoverOn(row.dataset.pick, row.dataset.slot ?? null);
    else if (e.target.closest(".cv-detail")) clearTimeout(hideTimer);
    else hideSoon();
  });
  el.addEventListener("mouseleave", hideSoon);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const t = e.target.closest("[data-cvstar],[data-rrow]");
      if (t) {
        e.preventDefault();
        t.click();
      }
    }
  });
  el.addEventListener(
    "error",
    (e) => {
      if (e.target?.classList?.contains("cc-hs")) e.target.classList.add("gone");
    },
    true,
  ); // a headshot that does not load is hidden: his logo under it shows (cash-view.js's rule)
  window.addEventListener("resize", () => {
    if (st.on) draw();
  });
  document.addEventListener("keydown", (e) => {
    if (st.on && e.key === "Escape" && st.focus && !document.querySelector(".cfm")) {
      st.focus = null;
      hideDetail();
      render();
    }
  });

  // ---- the teammates who are Out: the Console's inputs, read once per pull ----
  async function loadOuts() {
    const name = deps.slate(),
      key = `${name}|${deps.pull()}`;
    if (!name || st.outsKey === key) return;
    st.outsKey = key;
    try {
      const c = await api(`/api/slate/${encodeURIComponent(name)}/console`);
      if (st.outsKey !== key) return;
      st.inputs = c?.inputs ?? null;
      st.outs = bigOuts(c?.inputs);
      st.outsErr = null;
    } catch (e) {
      if (st.outsKey === key) {
        st.inputs = null;
        st.outs = null;
        st.outsErr = e.message;
      }
    }
    draw();
  }
  function setOpen(open) {
    if (open === st.on) return;
    st.on = open;
    el.hidden = !open;
    document.body.classList.toggle("cv-on", open);
    const q = new URLSearchParams(location.search);
    if (open) q.set("view", "constellation");
    else if (q.get("view") === "constellation") q.delete("view");
    history.replaceState(null, "", `?${q}`);
    deps.onToggle(open);
    if (open) {
      restore();
      loadOuts();
      draw();
    } else {
      st.focus = null;
      hideDetail();
      $(".cv-panel").classList.remove("open");
    }
  }
  function restore() {
    const name = deps.slate();
    if (st.slate === name) return;
    st.slate = name;
    st.checked = null;
    st.slots = EMPTY();
    st.fin = null;
    st.finKey = null;
    st.outsKey = null;
    st.outs = null;
    st.inputs = null;
    st.hovFin.clear();
    st.prev = new Set();
    st.note = null;
    st.focus = null;
    share.reset();
    try {
      const w = JSON.parse(tryStore(() => localStorage.getItem(WORK(name))) ?? "null");
      if (Array.isArray(w) && w.length === 8) st.slots = w.map((v) => (typeof v === "string" ? v : null));
    } catch {
      /* a damaged remembered lineup is only a lost convenience */
    }
  }
  return {
    toggle: (open = !st.on) => setOpen(open),
    close: () => setOpen(false),
    isOn: () => st.on,
    draw,
    setSlate(name) {
      if (st.on && name !== st.slate) {
        restore();
        loadOuts();
        draw();
      } else if (!st.on && name !== st.slate) st.slate = null;
    },
    refresh() {
      if (st.on) {
        loadOuts();
        draw();
      }
    },
  };
}
