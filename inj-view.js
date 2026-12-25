// The Injuries screen (Adam 2:16-2:17 PM 12-23): the fourth look in the header's BOARD group, beside GM Mode. Land on it and see at a glance who the major men out tonight are, and which Questionable men could
// change the best plays if they sit; + Starters and All injuries add the lesser men (Adam 2:33 PM 12-23). Read only: nothing is saved from here but the view. It draws from the board's own rows and the
// Console's own work as they stand, read the way GM Mode reads them (gm-model.js teamModel), so news, lineups and pulls move it as they move the Player list; the games missed, the league-wide tiers and the
// headshots are the same small answer GM Mode asks for (GET .../gm, server/slate/gm-route.js, baked on the public site).
// What a man's sitting moves (or, for a man out, what his absence gives), the order within a tier and never shown (Adam 2:57 PM 12-23: keep it basic), is worked by the what-if engine GM Mode's Sit button
// uses (whatif-model.js runWhatIf), once for each man and each situation of his team: the answers are kept by the slate, the pull and the team's minutes, so a new pull or a changed five works them again and
// a change of view works nothing. Nothing is worked while the screen is closed.
import { questionNow } from "./cash-rank.js?v=41b61d2b30c6";
import { oddsLabel, oddsHover } from "./q-odds.js?v=41b61d2b30c6";
import { createHeads } from "./head-src.js?v=41b61d2b30c6";
import { teamModel, whyOut } from "./gm-model.js?v=41b61d2b30c6";
import { runWhatIf, emptyEdits } from "./whatif-model.js?v=41b61d2b30c6";
import { teamStarted } from "./console-tipped.js?v=41b61d2b30c6";
import { tipMs, slateRefMs } from "./board-util.js?v=41b61d2b30c6";
import { injEntry, shiftOf, slateView, statusOf, weightOf, withLongOut, VIEWS } from "./inj-model.js?v=41b61d2b30c6";
import { screenHtml, footHtml, ruleWords } from "./inj-cards.js?v=41b61d2b30c6";
import { IPAD_QUERY } from "./columns.js?v=41b61d2b30c6";

const VIEW_KEY = "nbaboard.inj.view";
const CACHE_MAX = 600;

/** Every man of a team as gm-model.js teamModel holds him, once each: the five, the men out, the bench and the quiet lines. Pure. */
export function everyMan(t) {
  const seen = new Map();
  for (const m of [
    ...t.men,
    ...Object.values(t.rest).flat(),
    ...Object.values(t.gone).flat(),
    ...Object.values(t.outs).flat(),
  ])
    if (!seen.has(m.id)) seen.set(m.id, m);
  return [...seen.values()];
}

/**
 * deps: { S (board.js state), api, colourOf(team) -> { t1 }, when(tip) -> "7:00 PM ET", inj(id) (his injury ruling as the Player list shows it), settled(id), work() (the Console's work: console-card.js teamsNow),
 * newsRead(), onClose(), tryStore(fn) }. Returns { draw(), on(), open(), close(toList?) }.
 */
export function createInjView({
  S,
  api,
  colourOf,
  when,
  inj,
  settled,
  work,
  newsRead = () => true,
  onClose = () => {},
  tryStore = (f) => f(),
}) {
  const el = document.getElementById("injv"),
    sw = document.getElementById("pvsw"),
    btn = sw.querySelector("[data-inj]");
  let on = false,
    frame = 0,
    listAt = 0,
    view = VIEWS.find((v) => v === tryStore(() => localStorage.getItem(VIEW_KEY))) ?? VIEWS[0], // Stars, + Starters or All injuries, remembered as the other tabs' controls are
    ans = { key: null, slate: null, out: null, err: null },
    asking = null;
  const { headOf } = createHeads({ slate: () => S.name, redraw: () => draw() });
  const noImage = new Set();
  el.addEventListener(
    "error",
    (e) => {
      if (!e.target?.classList?.contains("cc-hs")) return;
      noImage.add(e.target.getAttribute("src"));
      e.target.classList.add("gone");
    },
    true,
  );

  const keyNow = () => `${S.name}|${S.slate?.built_from ?? ""}`;
  /** The games missed and headshots for the slate and pull on show, asked once each; a failure is kept and said in the foot. */
  function ask(fresh = false) {
    const key = keyNow(),
      slate = S.name;
    if ((!fresh && ans.key === key) || asking === key) return;
    asking = key;
    api(`/api/slate/${encodeURIComponent(slate)}/gm`)
      .then(
        (out) => ({ key, slate, out, err: null }),
        (e) => ({ key, slate, out: ans.slate === slate ? ans.out : null, err: e.message }),
      )
      .then((r) => {
        if (asking === key) asking = null;
        if (key !== keyNow()) return;
        ans = r;
        draw();
      });
  }

  // ---------- who gains: the what-if, once a man and situation ----------
  const worked = new Map();
  let failed = []; // names whose what-if threw on this draw, for the foot
  function shiftNow(m, plays, bt, sig) {
    const key = JSON.stringify([keyNow(), m.id, plays, sig]);
    if (worked.has(key)) return worked.get(key);
    if (worked.size > CACHE_MAX) worked.clear();
    let s = null;
    try {
      const result = plays ? runWhatIf(bt, [], { edits: emptyEdits(), ins: [m.id] }) : runWhatIf(bt, [m.id]);
      // a man the engine did not take (not on the Console's team, or already where it would put him) moves nothing: no line, rather than a false "nothing moves"
      const took = plays ? result.back.map(String).includes(m.id) : result.sitters.map(String).includes(m.id);
      s = took ? shiftOf(result, m.id, plays) : null;
    } catch (e) {
      console.error(`Injuries: what changes if ${m.name} ${plays ? "plays" : "sits"} could not be worked:`, e);
      failed.push(m.name);
    }
    worked.set(key, s);
    return s;
  }

  // His badge words ("Q/P 80%") ride as the truthy flag, as GM Mode reads him
  const isQ = (p) => {
    const ruling = inj(p.dk_id);
    const q = questionNow(p, ruling?.word ?? null, { settled: settled(String(p.dk_id)), nowMs: Date.now() }).question;
    return q === null ? false : { ...oddsLabel(q.odds), hover: oddsHover(q.odds) };
  };

  /**
   * Every man out, in doubt or Probable on the slate, as inj-model.js reads him. What his sitting moves is worked only where it decides an order: two or more men of one team at the same weight, a Star or
   * a Starter new or uncertain (each what-if is about 40 ms, and a team has one such man most nights).
   */
  function entriesNow(order, w, facts, tiers, longOut = []) {
    const out = [];
    failed = [];
    const now = Date.now();
    for (const code of order) {
      const rows = S.players.filter((p) => p.team === code),
        byId = new Map(rows.map((p) => [String(p.dk_id), p])),
        t = teamModel(code, rows, { work: w.teams?.[code] ?? null, facts, questionOf: isQ }),
        bt = { T: w.teams?.[code]?.T, S: w.teams?.[code]?.S },
        can = Boolean(bt.T?.tier) && !bt.T.tier.missing && !teamStarted(w.inputs, code, now),
        sig = rows.map((p) => [p.dk_id, p.minutes, p.ours?.playing, p.role_tonight]),
        mine = [];
      for (const m of everyMan(t)) {
        const p = byId.get(m.id),
          word = inj(m.id)?.word ?? null;
        if (!statusOf(m, word)) continue;
        // a man not out has no reason on gm-model's man: the report's, as GM Mode words an Out man's
        const man = m.why
          ? m
          : {
              ...m,
              why: { ...whyOut(p?.nba_reason ? `on the NBA injury report (${p.nba_reason})` : ""), kind: "hurt" },
            };
        const e = injEntry(man, p, { word, league: tiers[m.id] ?? null });
        if (e) mine.push({ e, man, p, word, league: tiers[m.id] ?? null });
      }
      const weighs = (x) => weightOf(x.e),
        tied = (x) =>
          (weighs(x) === "big" || weighs(x) === "mid") && mine.filter((y) => weighs(y) === weighs(x)).length > 1;
      for (const x of mine) {
        const shift = can && tied(x) ? shiftNow(x.man, x.man.out, bt, sig) : null;
        out.push(shift ? injEntry(x.man, x.p, { word: x.word, shift, league: x.league }) : x.e);
      }
    }
    // the men out a long while the board does not play stay listed, and those not on the salary file from our box scores (inj-model.js withLongOut)
    const teams = new Set(order);
    return withLongOut(
      out,
      longOut.filter((m) => teams.has(m.team)),
      { tiers, playersById: new Map(S.players.map((p) => [String(p.dk_id), p])) },
    );
  }

  // ---------- drawing ----------
  const held = { html: "", foot: "" };
  let stage = null,
    foot = null;
  function frameUp() {
    if (stage) return;
    el.textContent = "";
    stage = el.appendChild(document.createElement("div"));
    stage.className = "ij-view";
    foot = el.appendChild(document.createElement("div"));
    foot.className = "ij-foot";
    held.html = held.foot = "";
  }
  function wait(words) {
    if (el.querySelector(".ij-wait")?.textContent === words) return;
    stage = foot = null;
    el.innerHTML = `<div class="ij-wait">${words}</div>`;
  }
  function drawNow() {
    frame = 0;
    if (!on) return;
    const w = work();
    if (S.slate) ask();
    if (!S.slate || (!w.teams && !w.failed) || !newsRead() || (ans.slate !== S.name && asking))
      return wait("Reading the injuries...");
    const out = ans.slate === S.name ? ans.out : null,
      facts = out?.state === "ok" ? out.men : {},
      ref = slateRefMs(S.name) ?? Date.now(),
      games = [...S.slate.games].sort(
        (a, b) => (tipMs(a.tip, ref) ?? Infinity) - (tipMs(b.tip, ref) ?? Infinity) || a.game.localeCompare(b.game),
      ),
      order = games.flatMap((g) => [g.away, g.home]);
    const entries = entriesNow(
      order,
      w,
      facts,
      out?.tiers ?? {},
      out?.state === "ok" && Array.isArray(out.long_out) ? out.long_out : [],
    );
    const sv = slateView(entries, { view }),
      src = headOf(out),
      x = {
        rule: ruleWords(out?.tiers_rule ?? null),
        colourOf,
        flat: globalThis.matchMedia?.(IPAD_QUERY).matches === true,
        head: (e) => {
          const s = src({ dk_id: e.id }, false);
          return s && !noImage.has(s) ? s : null;
        },
      };
    const lines = [];
    if (ans.err)
      lines.push(`Games missed could not be counted (${ans.err}), so only what the board itself holds is shown.`);
    else if (out?.state === "unknown")
      lines.push(`Games missed could not be counted (${out.why}), so only what the board itself holds is shown.`);
    if (w.failed)
      lines.push(
        `The Console could not load (${w.failed}), so men are ordered by their own projection, not by what their sitting moves.`,
      );
    if (failed.length)
      lines.push(
        `What sitting moves could not be worked for ${failed.join(", ")}, so they are ordered by their own projection.`,
      );
    if (out && out.tiers_why)
      lines.push(`Player tiers could not be read (${out.tiers_why}), so each man is tiered by his role on the board.`);
    if (new URLSearchParams(location.search).get("view") !== "injuries") addressOf(true); // the slate's load rewrites the address
    frameUp();
    const html = screenHtml(
        sv,
        games.map((g) => ({ g, tip: when(g.tip) })),
        view,
        x,
      ),
      ft = footHtml(sv, lines);
    if (held.html !== html) {
      const a = stage.contains(document.activeElement) ? document.activeElement.dataset : null;
      stage.innerHTML = held.html = html;
      if (a?.dkId) stage.querySelector(`[data-dk-id="${CSS.escape(a.dkId)}"]`)?.focus({ preventScroll: true });
      else if (a?.injView)
        stage.querySelector(`[data-inj-view="${CSS.escape(a.injView)}"]`)?.focus({ preventScroll: true });
    }
    if (held.foot !== ft) foot.innerHTML = held.foot = ft;
  }
  /** Redraws once a frame however many events ask. */
  function draw() {
    if (on && !frame) frame = requestAnimationFrame(drawNow);
  }

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-inj-view]");
    if (!b || !VIEWS.includes(b.dataset.injView) || b.dataset.injView === view) return;
    view = b.dataset.injView;
    tryStore(() => localStorage.setItem(VIEW_KEY, view));
    drawNow();
  });

  // ---------- the switch ----------
  const addressOf = (v) => {
    const q = new URLSearchParams(location.search);
    if (v) q.set("view", "injuries");
    else if (q.get("view") === "injuries") q.delete("view");
    const s = q.toString();
    history.replaceState(null, "", s ? `?${s}` : location.pathname);
  };
  const light = (b, lit) => {
    b.classList.toggle("on", lit);
    b.setAttribute("aria-pressed", String(lit));
  };
  function setOn(v, toList = true) {
    if (v === on) return;
    on = v;
    document.body.classList.toggle("inj-on", on);
    el.hidden = !on;
    light(btn, on);
    if (on) {
      addressOf(true);
      if (S.slate) ask(Boolean(ans.err));
      draw();
      window.scrollTo(0, 0);
    } else {
      for (const b of sw.querySelectorAll("[data-pv]")) light(b, b.dataset.pv === "list");
      addressOf(false);
      onClose();
      window.scrollTo(0, toList ? listAt : 0);
    }
  }
  const openInj = () => {
    if (on) return;
    listAt = window.scrollY;
    sw.querySelector('[data-pv="list"]')?.click(); // the Cash ranks and GM Mode, when on, close through their own listeners
    setOn(true);
  };
  // before the Cash ranks' own listener on the same switch; GM Mode's button closes this screen as the Player list's does
  sw.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-inj]")) openInj();
      else if (on && e.target.closest("[data-pv],[data-gm]")) setOn(false);
    },
    true,
  );
  return { draw, on: () => on, open: openInj, close: (toList = true) => setOn(false, toList) };
}
