// The Cash ranks screen (Adam 12:39 PM-1:30 PM 12-07; rebuilt to his pick of the mock-ups, 1:19-1:59 PM 12-16): a switch, Player list | Cash ranks; the locks on a stage, five position columns under
// it (cash-cards.js), and the best lineup in the optimizer's place (cash-live.js). The ranks (cash-rank.js), the placing (cash-place.js) and the notes (cash-notes.js) are worked from the board as it
// stands at every draw, in Cash's own numbers whatever mode the optimizer is open on. The position chips show one column whole (G: PG and SG; F: SF and PF); the team chips, search and salary boxes
// thin the cards without moving anyone's column or number.
// What he presses on a man, Lock, Exclude, In or Out, is a list in this page's memory and nothing else (cash-temp.js): no other tab reads it, no press saves anything, and leaving the screen and
// coming back keeps it until Start over, another slate or a reload. The one thing that saves is Use as my working lineup, through the panel's own path.
// The search is asked of the server only when what it reads changes (cash-share.js), in two steps: the untouched board, which the changes are compared with, then the same board with his changes.
import { cashRanks, rankedLineup, leaveOut, questionOf, questionNow } from "./cash-rank.js?v=6169bfb8fdba";
import { createShareAsk } from "./cash-share.js?v=6169bfb8fdba";
import { cashContext, screenNotes } from "./cash-notes.js?v=6169bfb8fdba";
import { placeByPosition, COLUMNS } from "./cash-place.js?v=6169bfb8fdba";
import {
  stageHtml,
  mustHtml,
  mustOpenHtml,
  stageCardHtml,
  heroHtml,
  rowHtml,
  slimHtml,
  isThin,
  thinHtml,
  thinOpenHtml,
  satHtml,
  columnHtml,
  quietColumnHtml,
  SHOWN,
  noteText,
} from "./cash-cards.js?v=6169bfb8fdba";
import { IPAD_QUERY } from "./columns.js?v=6169bfb8fdba";
import { footHtml } from "./cash-foot.js?v=6169bfb8fdba";
import { liveHtml, seatedLineup, breaksList, spotProblem } from "./cash-live.js?v=6169bfb8fdba";
import { press, has, idsOf, changesSearch, settle, savedNotHere, bringSaved, lineupChange } from "./cash-temp.js?v=6169bfb8fdba";
import { createWhatifLayer } from "./whatif-page.js?v=6169bfb8fdba";
import { MAX_LAYER } from "./whatif-layer.js?v=6169bfb8fdba";
import { timeWords, keptWords, OUT_OF_REACH } from "./cash-time.js?v=6169bfb8fdba";
import { tipSpan } from "./check-clock.js?v=6169bfb8fdba";
import { inMode } from "./mode-rows.js?v=6169bfb8fdba";
import { filterPlayers } from "./filters.js?v=6169bfb8fdba";
import { fitMen, fitNames } from "./fit-names.js?v=6169bfb8fdba";
import { keepFocus, slateRefMs, remScale } from "./board-util.js?v=6169bfb8fdba";
import { createHeads } from "./head-src.js?v=6169bfb8fdba";
import { createOddsClock } from "./q-odds.js?v=6169bfb8fdba";

const TAB_COLUMNS = { ALL: COLUMNS, UTIL: COLUMNS, G: ["PG", "SG"], F: ["SF", "PF"] };
/** The columns a position chip shows, and whether each is shown whole. Pure. */
export const columnsFor = (tab, open) =>
  (TAB_COLUMNS[tab] ?? (COLUMNS.includes(tab) ? [tab] : COLUMNS)).map((k) => ({
    pos: k,
    open: COLUMNS.includes(tab) || open.has(k),
  }));

/** A phone or an upright tablet has no room for five columns: a bar of positions stands on top and one is on show at a time, so PF and C are one press away, never a scroll (Adam 11:27 AM 12-30). */
const ONE_QUERY = "(max-width:1023px)";
/** The cards' width, px, under which five columns take slim cards (cash.css, the container rule of the same width). */
const SLIM_PX = 1200;
/** The bar's buttons: the phone's first is the best lineup, which has no room beside the cards there. Pure. */
export const jumpList = (phone) => [...(phone ? ["LINEUP"] : []), ...COLUMNS];
/** What the bar has on show: his press, else its first. Pure. */
export const jumpAt = (phone, pressed) => (jumpList(phone).includes(pressed) ? pressed : jumpList(phone)[0]);
const jumpHtml = (phone, at) =>
  `<nav class="ck-jump" aria-label="Positions">${jumpList(phone)
    .map((k) => `<button data-ckjump="${k}" aria-pressed="${k === at}">${k === "LINEUP" ? "Lineup" : k}</button>`)
    .join("")}</nav>`;

/** How long the time line says a Re-run changed nothing. */
const SAME_MS = 10_000;

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
const LAST = /^\S+ (?:.*? )??((?:(?:da|de|di|del|la|van|von|st\.) )*\S+)$/i; // the little words belong to the last name: "da Silva"
/** How the screen says a man's name in a few words: "Camara", or "C. Johnson" when another man of the slate has that last name. Returns (id) -> words. Pure. */
export function shortNames(players) {
  const last = (p) => {
      const name = p.name
        .split(" ")
        .filter((w) => !SUFFIX.test(w))
        .join(" ");
      return LAST.exec(name)?.[1] ?? name;
    },
    seen = new Map();
  for (const p of players) seen.set(last(p), (seen.get(last(p)) ?? 0) + 1);
  const by = new Map(
    players.map((p) => [String(p.dk_id), seen.get(last(p)) > 1 ? `${p.name[0]}. ${last(p)}` : last(p)]),
  );
  return (id) => by.get(String(id)) ?? `DraftKings id ${id}`;
}

/**
 * deps: { S (board.js state: slate, players, tab and the filters), api, toast, colourOf, inj(id) (his injury ruling as the Player list shows it: board-marks.js), settled(id) (a confirmed start has
 * ended his Questionable tag: board-marks.js), news() (its news state), slate(), pull(), known(id) (a man an earlier pull held), saved() (his saved Cash picks on the board), useLineup(ids) (the
 * eight into the Cash working lineup: panel-create.js; returns { say }, the sentence the panel shows), check() (one look for new numbers: board-sync.js checkAll), onOpen() (this screen comes up: the Player list's filters are set aside), onClose() (the Player list is back) }. S.checked: the last look (board.js).
 * Returns { draw(), showTime() (a look for new numbers has ended), on(), close(), changes() }.
 */
export function createCashView({
  S,
  api,
  toast,
  colourOf,
  inj,
  chip = () => null,
  settled = () => false,
  news = () => null,
  slate,
  pull,
  known = () => null,
  saved = () => ({ locked: [], excluded: [] }),
  useLineup,
  check = async () => {},
  onOpen = () => {},
  onClose = () => {},
}) {
  const el = document.getElementById("cashv"),
    side = document.getElementById("cashlive"),
    sw = document.getElementById("pvsw");
  let on = false,
    ticking = null, // the time line's next second
    st = fresh(null),
    rows = { src: null, out: [], byId: new Map(), nameOf: String };
  /** What the screen holds for one slate. list: his changes; words: what the last press or board change took out of them; near: the last answer the ranks could read; good: the last answer that had a
   *  lineup, as it was drawn, with what it answered ({ near, lineup, men, set (setOf), rows }); stands: what is drawn is the answer for the board as the page holds it; shown: that answer; asOf: when the
   *  lineup on show was last worked out or confirmed (ms); pressed: he has pressed something since the last draw; from: where his last press was ("deck" or "panel"); lookFail: why the last look for new
   *  numbers failed, or null; errAt: since when an ask has been failing (ms), or null; rerun: his Re-run under way ({ was, asked }); same: until when the line says a Re-run changed nothing (ms); said:
   *  what Use as my working lineup did ({ text, of: the lineup }); notes: the foot is open; ranked: the cards are up; gap: the room held over the columns (px). */
  function fresh(name) {
    return {
      slate: name,
      list: [],
      words: [],
      near: null,
      good: null,
      open: new Set(),
      wide: new Set(), // the men in no best lineup whose thin line Adam opened
      column: new Map(),
      stands: false,
      shown: null,
      asOf: null,
      pressed: false,
      from: null,
      lookFail: null,
      errAt: null,
      rerun: null,
      same: 0,
      said: null,
      notes: false,
      ranked: false,
      gap: 0,
    };
  }
  const times = new WeakMap(); // an answer -> when it was last worked out or confirmed
  /** The part of his changes a lineup answers, whatever order he pressed them in. */
  const setOf = (list) =>
    JSON.stringify(
      list
        .filter((c) => c.kind !== "in")
        .map((c) => `${c.kind} ${c.id}`)
        .sort(),
    );
  const injWord = (id) => inj(id)?.word ?? null;
  const base = createShareAsk({ api, slate, onAnswer: () => draw() }), // the untouched board
    tried = createShareAsk({ api, slate, onAnswer: () => draw() }); // the board with his changes
  const oddsClock = createOddsClock(() => draw()); // a Questionable man's odds turn with the clock, so an idle page redraws when his time comes
  const { headOf } = createHeads({ slate, redraw: () => draw() }); // his headshot's address (head-src.js, shared with the Constellation tab)
  const noImage = new Set(); // addresses that did not load: his logo at once on the next draw, with no second ask
  for (const root of [el, side])
    root.addEventListener(
      "error",
      (e) => {
        if (!e.target?.classList?.contains("cc-hs")) return;
        noImage.add(e.target.getAttribute("src"));
        e.target.classList.add("gone");
      },
      true,
    );

  /** The board's rows in Cash's own numbers, worked again only when the board's rows are new. */
  function cashRows() {
    if (rows.src !== S.players) {
      const out = S.players.map((p) => inMode(p, "Cash"));
      rows = { src: S.players, out, byId: new Map(out.map((p) => [String(p.dk_id), p])), nameOf: shortNames(out) };
    }
    return rows;
  }
  const layer = createWhatifLayer({ api, slate, pull, players: () => cashRows().out, onChange: () => draw() });
  /** A name for a man in his changes, one the new board no longer holds included. */
  const nameOf = (id) => (cashRows().byId.has(id) ? cashRows().nameOf(id) : (known(id)?.name ?? `DraftKings id ${id}`));
  const doubtful = (id) => /^d/i.test(String(injWord(id) ?? "").trim());
  const questionable = (id) => Boolean(questionOf(cashRows().byId.get(id), injWord(id))) && !settled(id);

  /** His changes held against the board as it stands: another slate starts clean, and a man they name who is gone or really Out leaves them, said. */
  function hold() {
    if (st.slate !== slate()) {
      st = fresh(slate());
      tried.reset();
    }
    const { byId } = cashRows(),
      out = settle(st.list, { rowOf: (id) => byId.get(id) ?? null, doubtful, questionable, nameOf });
    if (out.dropped.length) Object.assign(st, { list: out.list, words: out.dropped });
    layer.set(idsOf(st.list, "out").map((id) => ({ kind: "out", id })));
  }

  /** The ranks of these men as this screen has them, on a near-best answer. */
  const ranksOf = (players, near) =>
    cashRanks(players, {
      injOf: injWord,
      noteOf: (id) => inj(id)?.note ?? null,
      settledOf: (id) => has(st.list, "in", id) || settled(id), // his In on a Questionable man ends the tag, as a confirmed start does
      nowMs: Date.now(),
      near,
    });

  /** The asks for the board and his changes, the newest answer kept for the ranks (st.near): { own (the untouched board's rows), b (its answer), touched, now (the answer for his changes), a (that answer
   *  when it is this board's, or null) }. */
  function asks(players, lost) {
    const own = cashRows().out,
      b = base.near(own, leaveOut(own, { injOf: injWord }), []),
      touched = changesSearch(st.list);
    if (!touched) tried.reset();
    // a man the engine could not sit is left out of the lineups instead, so no lineup holds a man Adam has Out
    const now = !touched
      ? b
      : layer.waiting() || !b.current
        ? tried.last()
        : tried.near(
            players,
            leaveOut(players, { injOf: injWord }),
            layer.changes().filter((c) => !lost.includes(c.id)),
            { locks: idsOf(st.list, "lock"), excludes: [...idsOf(st.list, "excl"), ...lost], soon: true },
          );
    const a = now.current && !now.error ? now.near : null;
    if (a && !a.error) st.near = a;
    return { own, b, touched, now, a };
  }

  /** What the panel shows for those asks, the lineup chosen by the ranks on show (res): { near (what the ranks read), change, busy (the lineup is being worked out), waiting (an answer is on its way, the
   *  ranks' too), old (the lineup held is not the answer to what he has pressed), stands, answer (the one that stands), why, error (an ask failed) }. */
  function answers(players, { own, b, touched, now, a }, res) {
    const error = now.error ?? b.error,
      locked = idsOf(st.list, "lock"),
      byId = new Map(players.map((p) => [String(p.dk_id), p])),
      tooMany = spotProblem(locked.map((id) => byId.get(id)).filter(Boolean)), // told at the press: no search can change it
      lineup = rankedLineup(a, res, locked),
      seatsById = new Map((res?.rows ?? []).map((r) => [String(r.p?.dk_id), r.seats])), // each man in the spot the near-best lineups seat him most (Adam 2:55 PM 12-23)
      seat = (ids) =>
        breaksList(ids, st.list)
          ? null
          : seatedLineup(
              ids,
              (id) => byId.get(String(id)) ?? null,
              slateRefMs(slate()) ?? Date.now(),
              (p) => seatsById.get(String(p.dk_id)) ?? null,
            );
    let why = tooMany;
    if (why === null && lineup) {
      // a top lineup this page cannot seat means the app's board is another one, so no choice made on this page's ranks is the answer either
      const men = seat(a.lineup.ids) && seat(lineup.ids);
      if (men) st.good = { near: a, lineup, men, set: setOf(st.list), rows: S.players };
      // the app's board is not this page's: a man of the lineup, or one he locked, is on one of them only
      else
        why =
          "The newest lineup does not fit the board on this page yet. It follows with the next check for new numbers.";
    } else if (why === null && a) why = a.lineup?.error ?? a.error ?? "No lineup could be made.";
    else if (why === null && now.error && !st.good)
      why = OUT_OF_REACH.test(now.error)
        ? "Could not reach the app. It is asked again at the next check."
        : `The best lineup could not be worked out: ${now.error}.`;
    return {
      near: st.near,
      // the untouched lineup is chosen the same way, by its own board's ranks, so only his presses show as changes
      change:
        touched && b.current && b.near
          ? lineupChange(st.good?.lineup, rankedLineup(b.near, ranksOf(own, b.near)))
          : lineupChange(null, null),
      busy: !now.current && !tooMany,
      waiting: !now.current,
      old: st.good !== null && (st.good.set !== setOf(st.list) || st.good.rows !== S.players),
      stands: a !== null && why === null,
      answer: a,
      why,
      error,
    };
  }

  function draw() {
    if (!on) {
      oddsClock.set([]);
      return;
    }
    if (!S.slate) return;
    hold();
    const players = layer.players(),
      sitting = idsOf(st.list, "out"),
      outNow = new Map(players.map((p) => [String(p.dk_id), p.whatif?.out === true])),
      lost = layer.waiting() ? [] : sitting.filter((id) => !outNow.get(id)),
      asked = asks(players, lost),
      res = ranksOf(
        players.filter((p) => !sitting.includes(String(p.dk_id))),
        st.near,
      ),
      got = answers(players, asked, res);
    const shut = (id) => has(st.list, "excl", String(id));
    for (const r of res.rows)
      if (shut(r.p.dk_id)) {
        r.excluded = true;
        r.lock = false; // no lineup here can use him, so he is no lock to show
      }
    const quiet = got.waiting && got.near === null,
      place = placeByPosition(res.rows, {
        stay: (r) => (r.excluded ? (st.column.get(String(r.p.dk_id)) ?? null) : null),
      }),
      ctx = cashContext(players, S.slate.games),
      head = headOf(got.near);
    if (!quiet) for (const [id, e] of place.placeOf) st.column.set(String(id), e.pos);
    const x = {
      has: (kind, id) => has(st.list, kind, id),
      colourOf,
      inj,
      n: res.near && !res.near.error ? res.near.n : null,
      chip,
      head: (p) => {
        const src = head(p);
        return src && !noImage.has(src) ? src : null;
      },
    };
    st.errAt = got.error ? (st.errAt ?? Date.now()) : null;
    drawDeck({ res, place, x, sitting, got, quiet, notesOf: (e) => screenNotes(e.r.p, ctx, injWord) });
    oddsClock.set(res.rows);
    st.stands = got.stands;
    if (got.stands) {
      st.shown = got.answer;
      if (!times.has(st.shown) || (st.pressed && st.lookFail === null)) times.set(st.shown, Date.now());
      st.asOf = times.get(st.shown);
    }
    st.pressed = false;
    drawLive({ got, x, lost });
    if (st.rerun?.asked && !got.busy) {
      if (got.stands && drawnNow() === st.rerun.was) st.same = Date.now() + SAME_MS;
      st.rerun = null;
    }
    showTime();
  }

  /** The shares and the lineup on show, to tell whether a Re-run moved them. */
  const drawnNow = () => JSON.stringify([st.good?.near.counts, st.good?.near.lineups, st.good?.lineup]);
  /** The time line's words, on the page without a redraw: after every draw, when a look for new numbers ends, and each second as the ages run. */
  function showTime() {
    clearTimeout(ticking);
    if (!on || !S.slate) return;
    const c = S.checked?.slate === st.slate ? S.checked : {},
      nowMs = Date.now(),
      lookFail = c.failed === true ? (S.upd?.failed?.reason ?? "no reason given") : null;
    if (lookFail !== st.lookFail) {
      st.lookFail = lookFail;
      return draw(); // the panel's sentence about it comes or goes
    }
    if (st.errAt !== null && lookFail === null && c.atMs > st.errAt) {
      st.errAt = null; // the app has answered a look since the ask failed: asked again, not left until he presses Re-run
      base.renew();
      tried.renew();
      if (layer.problems().length) layer.load(true);
      return draw();
    }
    if (st.stands && c.atMs > st.asOf) times.set(st.shown, (st.asOf = c.atMs)); // a look that found the board as it stands confirms the lineup
    const w = timeWords({
      nowMs,
      span: tipSpan(st.slate, S.slate.games),
      asOfMs: st.asOf,
      working: !st.stands && st.errAt === null,
      failed: lookFail !== null || st.errAt !== null,
      waiting: c.waiting === true,
      nothingNew: nowMs < st.same,
      newsMs: c.newsReadMs ?? null,
      site: Boolean(globalThis.nbadfsSitePull),
    });
    for (const part of ["now", "news"]) {
      const box = side.querySelector(`[data-cktime="${part}"]`);
      if (!box) continue;
      box.textContent = w[part].text;
      box.classList.toggle("late", w[part].late);
    }
    const b = side.querySelector("[data-ckrerun]");
    if (b) {
      b.textContent = st.rerun ? "Working" : "Re-run";
      b.disabled = Boolean(st.rerun);
    }
    ticking = setTimeout(showTime, 1000);
    return undefined;
  }
  /** His Re-run (Adam 3:27 PM 12-16): one look for new numbers, then the shares and the lineup searched for afresh on the board as it then stands, his changes with them. Nothing is pulled or saved. */
  async function rerun() {
    if (st.rerun) return;
    const mine = (st.rerun = { was: drawnNow(), asked: false });
    st.same = 0;
    showTime();
    await check();
    if (st.rerun !== mine) return; // another slate is on show
    base.renew();
    tried.renew();
    mine.asked = true;
    draw();
  }

  /** The stage, the columns and the foot; quiet: the shares have never been in, so the headings stand alone. */
  function drawDeck({ res, place, x, sitting, got, quiet, notesOf }) {
    // the Player list's Locked, Excluded and Starred filters read his saved picks and have no chip on this screen, so they do not thin it
    const pick = null, // the Check filter belongs to the Player list only (Adam 5:16 PM 12-23)
      men = res.rows.map((r) => r.p),
      keep = new Set(filterPlayers(men, { ...S, tab: "ALL", pickFilter: pick }, {}).map((p) => p.dk_id)),
      kept = (e) => keep.has(e.r.p.dk_id);
    const locks = res.rows
      .filter((r) => r.lock)
      .map((r) => place.placeOf.get(r.p.dk_id))
      .filter((e) => e && kept(e)); // best first
    const sat = sitting.map((id) => cashRows().byId.get(id)).filter(Boolean),
      columnOf = (p) => st.column.get(String(p.dk_id)) ?? COLUMNS.find((k) => p.positions?.includes(k)),
      phone = globalThis.document?.body?.classList?.contains?.("phone") === true,
      one = phone || globalThis.matchMedia?.(ONE_QUERY).matches === true,
      at = one ? jumpAt(phone, st.jump) : null,
      shown = at && at !== "LINEUP" ? [{ pos: at, open: st.open.has(at) }] : at ? [] : columnsFor(S.tab, st.open);
    if (globalThis.document?.body?.dataset) {
      if (at) document.body.dataset.ckjump = at === "LINEUP" ? "lineup" : "pos";
      else delete document.body.dataset.ckjump;
    }
    // An iPad and a narrow window draw every play as the same compact card (no bigger one heading a column), and says a teammate's "X OUT" line once for a team, on its first card
    const flat =
        globalThis.matchMedia?.(IPAD_QUERY).matches === true || (el.clientWidth > 0 && el.clientWidth <= SLIM_PX),
      said = new Set();
    // a phone draws a lock as two lines above the best lineup, its card behind the arrow
    const lockCard = (e) =>
      !phone
        ? stageCardHtml(e, notesOf(e), x)
        : st.wide.has(String(e.r.p.dk_id))
          ? mustOpenHtml(e, notesOf(e), x)
          : mustHtml(e, x);
    const cardNotes = (e) =>
      notesOf(e).filter((n) => {
        const text = noteText([n]),
          key = `${e.r.p.team}|${text}`;
        if (!flat || !/ OUT\b/.test(text)) return true;
        return said.has(key) ? false : Boolean(said.add(key));
      });
    const html = {
      slim: slimHtml,
      hero: (e) => (flat ? rowHtml : heroHtml)(e, cardNotes(e), x),
      row: (e) =>
        !isThin(e.r, x)
          ? rowHtml(e, cardNotes(e), x)
          : st.wide.has(String(e.r.p.dk_id))
            ? thinOpenHtml(e, cardNotes(e), x)
            : thinHtml(e, x),
      sat: (p) => satHtml(p, x),
    };
    const cols = shown.map(({ pos, open }) =>
      quiet
        ? quietColumnHtml(pos)
        : columnHtml(pos, place.columns[pos], {
            keep: kept,
            open,
            top: locks.length ? SHOWN.stage : SHOWN.plain,
            html,
            shut: (e) => e.r.excluded === true,
            sat: sat.filter((p) => columnOf(p) === pos),
          }),
    );
    const down = got.error && OUT_OF_REACH.test(got.error) ? "the app could not be reached" : got.error;
    paintDeck(
      !quiet,
      `${at ? jumpHtml(phone, at) : ""}${quiet ? "" : stageHtml(locks, lockCard)}<div class="ck-cols" style="--cols:${shown.length}">${cols.join("")}</div>` +
        footHtml(res, {
          open: st.notes,
          report: S.slate.nba_report ?? null,
          news: news(),
          site: Boolean(globalThis.nbadfsSitePull),
          tagLog: S.slate.q_log ?? null,
          unplaced: place.unplaced.length,
          shareError: got.near ? null : down, // with the last good ranks still up, the panel's sentence says it
          noHead: got.near ? res.rows.filter((r) => !x.head(r.p)).length : 0,
        }),
    );
  }

  /** A team the minutes could not be worked again for, as the panel says it. */
  function minutesWords(why) {
    const team = /^(\w+)'s game has started/.exec(why)?.[1];
    if (team) return `${team} has started, so its minutes stay as they are.`;
    return OUT_OF_REACH.test(why)
      ? "Could not reach the app, so no minutes were worked again."
      : `Minutes not worked again: ${why}.`;
  }
  /** His Questionable tag in the lineup, or null: the cards' own rule, his In and a confirmed start ending it. */
  const tagOf = (p) => {
    const id = String(p.dk_id);
    return questionNow(p, injWord(id), {
      settled: has(st.list, "in", id) || settled(id),
      note: inj(id)?.note ?? null,
      nowMs: Date.now(),
    }).question;
  };

  /** The live lineup. */
  function drawLive({ got, x, lost }) {
    const picks = saved(),
      words = [...st.words],
      failed = got.error ?? st.lookFail;
    if (failed && st.good) words.push(keptWords(failed, st.asOf));
    for (const why of layer.problems()) words.push(minutesWords(why));
    if (lost.length && !layer.problems().length)
      words.push(
        `${lost.map(nameOf).join(" and ")} could not be sat by the engine, so he is only left out of the lineups.`,
      );
    paint(
      side,
      liveHtml({
        list: st.list,
        nameOf,
        men: st.good?.men ?? null,
        total: st.good?.lineup.total ?? null,
        floor: st.good?.lineup.floor ?? null,
        top: st.good?.lineup.top_floor ?? null,
        near: st.good?.near ?? null,
        change: got.change,
        busy: got.busy,
        old: got.old,
        why: got.why,
        words,
        said: st.good && st.said?.of === st.good.lineup.ids.join() ? st.said.text : null,
        questionOf: tagOf,
        saved: savedNotHere(st.list, picks),
        savedWhy: picks.unreadable
          ? "Your saved Cash locks and excludes could not be read, so none can be brought in."
          : null,
        head: x.head,
        colourOf,
      }),
    );
  }

  const painted = new Map(); // root -> the markup on it: the page redraws on many events, and one that changes nothing must not replace a button under his finger
  function paint(root, html) {
    if (painted.get(root) === html) return;
    painted.set(root, html);
    keepFocus(root, () => {
      root.innerHTML = html;
    });
    fit();
  }
  /** Fits the names. The screen (cards and best lineup) is one list: whole names, a long one or two shortened alone (fit-names.js fitMen). */
  function fit() {
    // the stage's large card reads as the whole name already: his first name on its own line, the surname under it
    for (const stage of el.querySelectorAll(".ck-stage")) fitNames(stage);
    fitMen([el, side].flatMap((root) => [...root.querySelectorAll("[data-fit]:not([data-fit-last])")]));
  }

  const rems = (px) => (px > 0 ? `${px / (16 * remScale())}rem` : "");
  /** Empty room over the columns, px. */
  function setGap(px) {
    st.gap = px;
    el.style.paddingTop = rems(px);
  }
  /**
   * The cards, with the columns left where they were on his screen: the gold cards above them come and go, and the page is scrolled by the same amount. At the top of the page, where a card that goes leaves
   * nothing to scroll by, its room stays empty until he has scrolled past it. After a press in the panel the panel is what he is looking at, so the scroll is put back when it would move that.
   * ranked: these are the cards, not the headings a first load starts with; only cards over cards keep a place.
   */
  function paintDeck(ranked, html) {
    if (painted.get(el) === html) return;
    const columnsAt = () => el.querySelector(".ck-cols")?.getBoundingClientRect().top ?? null,
      at = st.ranked ? columnsAt() : null;
    st.ranked = ranked;
    if (at === null || at > window.innerHeight) {
      if (el.style) {
        setGap(0);
        el.style.minHeight = "";
      }
      paint(el, html);
      return;
    }
    const panelAt = side.getBoundingClientRect().top,
      y = window.scrollY;
    el.style.minHeight = rems(el.offsetHeight); // the page never gets shorter than his place in it while the cards are changed
    setGap(0);
    paint(el, html);
    const by = columnsAt() - at;
    if (st.from === "panel") {
      window.scrollBy(0, by);
      if (Math.abs(side.getBoundingClientRect().top - panelAt) > 1) window.scrollTo(0, y);
    } else {
      const short = -(window.scrollY + by);
      setGap(short >= 1 ? short : 0);
      window.scrollBy(0, by);
    }
    const under = el.lastElementChild.getBoundingClientRect().bottom;
    el.style.minHeight = under < window.innerHeight ? rems(window.innerHeight - el.getBoundingClientRect().top) : "";
  }
  window.addEventListener("scroll", () => {
    const gap = st.gap;
    if (!on || !gap || el.getBoundingClientRect().top + gap > 0) return;
    setGap(0);
    window.scrollBy(0, -gap);
  });

  function setOn(v) {
    if (v === on) return;
    on = v;
    st.ranked = false; // a screen just opened starts where the page is
    document.body.classList.toggle("cash-on", on);
    el.hidden = !on;
    side.hidden = !on;
    for (const b of sw.querySelectorAll("[data-pv]")) {
      b.classList.toggle("on", (b.dataset.pv === "cash") === on);
      b.setAttribute("aria-pressed", String((b.dataset.pv === "cash") === on));
    }
    if (on) onOpen();
    if (on) layer.load(true); // his Console work may have moved since the screen was last open; read ahead, so a first Out waits on nothing
    draw();
    if (!on) onClose();
  }
  sw.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pv]");
    if (b) setOn(b.dataset.pv === "cash");
  });

  function change(next, words = []) {
    if (next === st.list) return;
    Object.assign(st, { list: next, words, pressed: true, said: null });
    draw();
  }
  /** Use as my working lineup: the eight go to the Optimizer, and the panel says where they are. */
  function use() {
    if (!st.good) return;
    const out = useLineup(st.good.men.map((p) => p.dk_id));
    st.said = out?.say ? { text: out.say, of: st.good.lineup.ids.join() } : null;
    draw();
  }
  function onPress(e, from) {
    const t = e.target.closest(
      "[data-ck],[data-ckall],[data-ckjump],[data-ckwide],[data-ckover],[data-ckbring],[data-ckuse],[data-ckrerun]",
    );
    if (!t || t.disabled) return;
    st.from = from;
    const { ck, man, ckall, ckwide, ckjump } = t.dataset;
    if (ck) {
      const next = press(st.list, ck, man, { questionable: questionable(man) }),
        unlocked = ck === "out" && has(st.list, "lock", man) && has(next, "out", man);
      if (idsOf(next, "out").length > MAX_LAYER) toast(`At most ${MAX_LAYER} men can be out on this screen at once.`);
      else change(next, unlocked ? [`${nameOf(man)} was locked; he is out, so the lock is off.`] : []);
    } else if (ckjump) {
      st.jump = ckjump;
      draw();
      window.scrollTo(0, 0);
    } else if (ckall) {
      if (!st.open.delete(ckall)) st.open.add(ckall);
      draw();
    } else if (ckwide) {
      if (!st.wide.delete(ckwide)) st.wide.add(ckwide);
      draw();
    } else if ("ckrerun" in t.dataset) rerun();
    else if ("ckover" in t.dataset) change([]);
    else if ("ckbring" in t.dataset) change(bringSaved(st.list, saved()));
    else use();
  }
  el.addEventListener("click", (e) => onPress(e, "deck"));
  side.addEventListener("click", (e) => onPress(e, "panel"));
  el.addEventListener(
    "toggle",
    (e) => {
      if (e.target.classList?.contains("ck-foot")) st.notes = e.target.open;
    },
    true,
  );
  const refit = () => {
    if (on) fit();
  };
  window.addEventListener("resize", refit);
  document.fonts?.ready.then(refit); // the names were measured before the page's fonts arrived
  return { draw, showTime, on: () => on, close: () => setOn(false), changes: () => st.list };
}
