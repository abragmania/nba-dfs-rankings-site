// The GM Mode screen (Adam 1:15-4:07 PM 12-16): the third tab beside Player list and Cash ranks, ONE team at a time filling the screen, who starts, who is out, who is back and who is Questionable, in pictures and
// a sentence or two; a row of tonight's games across the top picks the team. Read only: nothing is saved from here but the team last looked at. It draws from the board's own rows and the Console's own work as
// they stand (gm-model.js, gm-words.js, gm-cards.js), so news, lineups and pulls move it as they move the Player list; only the markup that changed is replaced, so he keeps his place and no picture blinks.
// What the rows do not carry (games missed, comebacks, headshots) is one small answer for the whole slate asked for when the tab is open (GET .../gm, server/slate/gm-route.js), so switching teams asks
// nothing. Who gains if a Questionable man sits is worked for the team on show by the what-if engine the Scenario tab and the cash ranks use, and so is the screen's own what-if (Adam 11:00 AM 12-22):
// any man flipped to sit or, when out, to play, the team redrawn from the engine's answer. That is held on this page alone, is never saved, and ends with the team, the pull or the tab.
import { questionNow } from "./cash-rank.js?v=fd37940e37b0";
import { oddsLabel, oddsHover } from "./q-odds.js?v=fd37940e37b0";
import { createHeads } from "./head-src.js?v=fd37940e37b0";
import { teamModel, gainsIf, seatsIf, whatIfRows, newsScore, newsMark, onStage } from "./gm-model.js?v=fd37940e37b0";
import { gainWords, whatIfWords } from "./gm-words.js?v=fd37940e37b0";
import { pickerHtml, sceneHtml, footHtml } from "./gm-cards.js?v=fd37940e37b0";
import { runWhatIf, emptyEdits } from "./whatif-model.js?v=fd37940e37b0";
import { outFor } from "./figures.js?v=fd37940e37b0";
import { teamStarted } from "./console-tipped.js?v=fd37940e37b0";
import { tipMs, slateRefMs } from "./board-util.js?v=fd37940e37b0";

const named = (men, max = 8) =>
  `${men.slice(0, max).join(", ")}${men.length > max ? ` and ${men.length - max} more` : ""}`;
const TEAM_KEY = "nbaboard.gm.team";
const RECHECK_MS = 3_000;
const RECHECKS = 4;
const WAIT_AGAIN_MS = 400; // how often the wait line looks again for what it waits on

/** The team to open on when he has not picked one: the one with the most news tonight, the first in tip order on a tie. Pure. */
export function firstTeam(order, scoreOf) {
  let best = null;
  for (const code of order) if (best === null || scoreOf(code) > scoreOf(best)) best = code;
  return best;
}
/** The team a left (-1) or right (+1) arrow moves to, round the ends of the row; the first when none is on. Pure. */
export const stepTeam = (order, on, by) =>
  order.length ? order[(Math.max(order.indexOf(on), 0) + by + order.length) % order.length] : null;
/** The address of the picture a man is shown with: the large one where he stands large, the small one when that did not load, and null, his team's logo, when neither did or he has none. src(big) -> his address or null; failed: the addresses that did not load. Pure. */
export const pictureOf = (src, failed, big = false) =>
  (big ? [true, false] : [false]).map(src).find((s) => s && !failed.has(s)) ?? null;

/**
 * What could not be read or counted of the team on show, named: its men's missed games and pictures, its chart and its five; and of the whole tab, what failed. t: gm-model.js teamModel; why: the missed
 * games could not be counted at all; chartFailed: the Console's charts could not be read; faceless: the names of his men with no picture. Pure.
 */
export function footLines(t, { why, chartFailed, faceless }) {
  const lines = [],
    noCount = t.men.filter((m) => m.out && m.flip !== "sits" && m.missed === null).map((m) => m.name);
  if (why)
    lines.push(
      `Games missed and comebacks could not be counted (${why}), so only what the board itself holds is shown.`,
    );
  if (noCount.length) lines.push(`Games missed not known, so no count is shown: ${named(noCount)}.`);
  if (chartFailed)
    lines.push(
      `The Console's depth charts could not be read (${chartFailed}), so men stand at their DraftKings positions.`,
    );
  else if (!t.chart) lines.push("No depth chart for this team, so the men stand at their DraftKings positions.");
  if (t.five.some((s) => !s.man)) lines.push("Fewer than five starters are named.");
  if (t.unranked?.length)
    lines.push(`No team number (no minutes this season or last to rank by): ${named(t.unranked)}.`);
  if (faceless.length) lines.push(`Team logo in place of a photo: ${named(faceless)}.`);
  return lines;
}

/**
 * deps: { S (board.js state: slate, players, name), api, colourOf(team) -> { t1 }, when(tip) -> "7:00 PM ET", inj(id) (his injury ruling as the Player list shows it), settled(id) (a confirmed start has ended
 * his Questionable tag), work() (the Console's work: console-card.js teamsNow), newsRead() (the first read of the injury news is in, or failed), onClose() (the Player list is back), tryStore(fn) }.
 * recheck() (the board's look for new numbers now, board-sync.js checkAll). Returns { draw(), on(), open(team?), close(toList?) }.
 */
export function createGmView({
  S,
  api,
  colourOf,
  when,
  inj,
  settled,
  work,
  recheck = () => {},
  newsRead = () => true,
  onClose = () => {},
  tryStore = (f) => f(),
}) {
  const el = document.getElementById("gmv"),
    sw = document.getElementById("pvsw"),
    btn = sw.querySelector("[data-gm]");
  let on = false,
    frame = 0,
    listAt = 0,
    pick = null, // the team on show
    ans = { key: null, out: null, err: null }, // the /gm answer held: key names the slate and pull it was asked for
    asking = null;
  const { headOf } = createHeads({ slate: () => S.name, redraw: () => draw() });
  const noImage = new Set(); // addresses that did not load: the small picture, then his team's logo, on the next draw, with no second ask
  el.addEventListener(
    "load",
    (e) => {
      if (e.target?.classList?.contains("cc-hs")) e.target.classList.add("in"); // gm.css hides the logo behind it only now
    },
    true,
  );
  el.addEventListener(
    "error",
    (e) => {
      if (!e.target?.classList?.contains("cc-hs")) return;
      noImage.add(e.target.getAttribute("src"));
      e.target.classList.add("gone");
      draw();
    },
    true,
  );

  const keyNow = () => `${S.name}|${S.slate?.built_from ?? ""}`;
  /** The games missed and comebacks for the slate and pull on show, asked once each; a failure is kept and said in the notes, and asked again when the tab is next opened or a pull lands. */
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

  // ---------- who gains if a Questionable man sits ----------
  const worked = new Map(); // a team's situation and the man sitting -> [{ id, starts, more }]
  const sitKey = (t, m) => JSON.stringify([S.name, m.id, t.men.map((x) => [x.id, x.min, x.out, x.starter])]);
  function gainsOf(m, bt) {
    try {
      const result = runWhatIf(bt, [m.id]);
      return gainsIf(result, m, seatsIf(bt, result.r1.rows));
    } catch (e) {
      console.error(`GM Mode: what changes if ${m.name} sits could not be worked:`, e);
      return [];
    }
  }
  /** The line under each Questionable man of the team on show: id -> "McLaughlin starts, Bryant +9". Worked within the draw (about 10 ms a man, once for each situation), so the scene never moves to make room for a line that comes later. */
  function gainsNow(t, w) {
    const by = new Map(),
      bt = { T: w.teams?.[t.code]?.T, S: w.teams?.[t.code]?.S };
    if (!bt.T?.tier || bt.T.tier.missing || teamStarted(w.inputs, t.code, Date.now())) return by;
    const say = (id) => t.names[id] ?? null; // also a man the bench is too short to show: with the regular out he may be the one who starts
    if (worked.size > 400) worked.clear();
    for (const m of t.men.filter((x) => x.q)) {
      const key = sitKey(t, m);
      if (!worked.has(key)) worked.set(key, gainsOf(m, bt));
      by.set(m.id, gainWords(worked.get(key), say));
    }
    return by;
  }

  // ---------- the what-if ----------
  const flips = new Map(); // id -> "sits" | "plays", of the team on show
  let flipsFor = ""; // the slate, pull and team they were made on: another ends them
  const canWork = (w, code) => {
    const tier = w.teams?.[code]?.T?.tier;
    return Boolean(tier) && !tier.missing;
  };
  /** The team redrawn with the flips: { t, words, lines (what could not be worked, for the foot) }, t and words null when the engine failed; null with no flip left. model(rows, more): teamModel for this team. */
  function whatIfNow(tonight, w, men, model) {
    const out = new Map(men.map((p) => [String(p.dk_id), outFor(p, { engine: true })]));
    for (const [id, kind] of flips) if (out.get(id) !== (kind === "plays")) flips.delete(id); // news has since made it so, or he is gone
    if (!flips.size) return null;
    const of = (kind) => [...flips].filter(([, k]) => k === kind).map(([id]) => id);
    try {
      const result = runWhatIf(w.teams[tonight.code], of("sits"), { edits: emptyEdits(), ins: of("plays") }),
        { rows, tonight: before, unworked, kept } = whatIfRows(men, result, flips),
        said = (kind) => of(kind).map((id) => tonight.names[id]),
        lines = [];
      if (unworked.length) lines.push(`The Console cannot work these, so nothing moves for them: ${named(unworked)}.`);
      if (kept.length) lines.push(`Not on the Console, so tonight's minutes are kept: ${named(kept)}.`);
      return { t: model(rows, { flips, tonight: before }), words: whatIfWords(said("sits"), said("plays")), lines };
    } catch (e) {
      console.error(`GM Mode: the what-if for ${tonight.code} could not be worked:`, e);
      return { t: null, words: null, lines: [`The what-if could not be worked (${e.message}), so tonight is shown.`] };
    }
  }

  // ---------- drawing ----------
  const held = { bar: "", scene: "", notes: "", pick: null };
  let bar = null,
    stage = null,
    notes = null;
  function frameUp() {
    if (bar) return;
    el.textContent = "";
    [bar, stage, notes] = ["gm-bar", "gm-view", "gm-foot"].map((cls) => {
      const box = el.appendChild(document.createElement("div"));
      box.className = cls;
      return box;
    });
    bar.addEventListener("scroll", cueMore, { passive: true });
    Object.assign(held, { bar: "", scene: "", notes: "", pick: null });
  }
  /** Marks the sides of the picker's row that have games out of sight, so gm.css can fade those edges. */
  function cueMore() {
    bar.classList.toggle("more-l", bar.scrollLeft > 2);
    bar.classList.toggle("more-r", bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2);
  }
  /** Lights the picked team; on a phone, where the row scrolls, its game is brought into sight, on opening too (gm.css snaps the row, so no pill is cut). */
  function lightPick(team) {
    for (const b of bar.querySelectorAll("[data-gm-team]")) light(b, b.dataset.gmTeam === team);
    const b = bar.querySelector(".on");
    if (b && held.pick !== team && bar.scrollWidth > bar.clientWidth) {
      const g = b.closest?.(".gm-pg") ?? b,
        left = g.getBoundingClientRect().left - bar.getBoundingClientRect().left + bar.scrollLeft;
      bar.scrollTo({ left: left - (bar.clientWidth - g.offsetWidth) / 2, behavior: "smooth" });
    }
  }
  function paint(html, team) {
    frameUp();
    const barNew = held.bar !== html.bar;
    if (barNew) {
      const a = bar.contains(document.activeElement) ? document.activeElement.dataset.gmTeam : null,
        left = bar.scrollLeft;
      bar.innerHTML = held.bar = html.bar;
      bar.scrollLeft = left;
      if (a) bar.querySelector(`[data-gm-team="${CSS.escape(a)}"]`)?.focus({ preventScroll: true });
    }
    if (barNew || held.pick !== team) lightPick(team);
    if (held.scene !== html.scene) {
      const a = stage.contains(document.activeElement) ? document.activeElement.dataset : null;
      stage.innerHTML = held.scene = html.scene;
      if (held.pick !== null && held.pick !== team) {
        stage.classList.remove("swap");
        void stage.offsetWidth; // the quiet fade starts again from the first frame
        stage.classList.add("swap");
      }
      const again = a?.gmFlip
        ? `[data-gm-flip="${CSS.escape(a.gmFlip)}"]`
        : a?.dkId
          ? `[data-dk-id="${CSS.escape(a.dkId)}"]`
          : a?.cardConsole
            ? ".gm-tm"
            : a?.gmTeam
              ? ".gm-vs"
              : null;
      if (again) stage.querySelector(again)?.focus({ preventScroll: true });
    }
    if (held.notes !== html.notes) notes.innerHTML = held.notes = html.notes;
    held.pick = team;
    fit();
    cueMore();
  }
  /** The scene takes the screen below the bar: its top is read from the page, so a banner above it takes its own room. */
  function fit() {
    el.style.setProperty("--gm-top", `${Math.max(el.getBoundingClientRect().top + window.scrollY, 0)}px`);
  }
  window.addEventListener("resize", () => on && fit());
  // His badge words ("Q/P 80%") ride as the truthy flag, so GM Mode shows the lean without opening his card (Adam 5:53 PM 12-22).
  const isQ = (p) => {
    const ruling = inj(p.dk_id);
    const q = questionNow(p, ruling?.word ?? null, { settled: settled(String(p.dk_id)), nowMs: Date.now() }).question;
    return q === null ? false : { ...oddsLabel(q.odds), hover: oddsHover(q.odds) };
  };
  // While the wait line stands the draw is tried again by itself: every read can be in with nothing left to ask for a redraw, and the page then sat on the wait line until something else moved (seen 12-31, a load of ?view=gm after other screens).
  let waitTimer = 0;
  function wait(words) {
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      if (!on) return;
      if (frame) cancelAnimationFrame(frame);
      drawNow();
    }, WAIT_AGAIN_MS);
    if (el.querySelector(".gm-wait")?.textContent === words) return;
    bar = stage = notes = null;
    el.innerHTML = `<div class="gm-wait">${words}</div>`;
  }
  /** Where the next and the one before in the row get their pictures loaded ahead, so a press shows the face at once. */
  const kept = new Set(),
    loaded = new Set();
  function preload(order, teams, x) {
    for (const by of [-1, 1]) {
      const t = teams.get(stepTeam(order, pick, by));
      for (const m of t?.men ?? []) {
        const src = x.head(m, m.starter || onStage(m));
        if (!src || loaded.has(src) || noImage.has(src)) continue;
        loaded.add(src);
        const img = new Image();
        img.src = src;
        kept.add(img);
      }
    }
  }
  /** An Out he marks on the Console reaches the board a few seconds before the five it makes: the team then has an open place, so the board is asked again at once and not at its next regular look; a few times at most. */
  let asks = 0,
    askTimer = 0;
  function settleFive(changing) {
    if (!changing) asks = 0;
    else if (!askTimer && asks < RECHECKS) {
      asks++;
      askTimer = setTimeout(() => {
        askTimer = 0;
        if (on) Promise.resolve(recheck()).then(draw);
      }, RECHECK_MS);
    }
  }
  function drawNow() {
    frame = 0;
    if (!on) return;
    const w = work();
    if (S.slate) ask();
    // nothing is drawn until the rows, the seats, the news and the games missed are all in, so no face changes place and no word or figure is taken back
    if (!S.slate || (!w.teams && !w.failed) || !newsRead() || (ans.slate !== S.name && asking))
      return wait("Reading the teams...");
    const out = ans.slate === S.name ? ans.out : null,
      facts = out?.state === "ok" ? out.men : {},
      tiers = out?.tiers ?? {},
      ref = slateRefMs(S.name) ?? Date.now(),
      games = [...S.slate.games].sort(
        (a, b) => (tipMs(a.tip, ref) ?? Infinity) - (tipMs(b.tip, ref) ?? Infinity) || a.game.localeCompare(b.game),
      );
    const order = games.flatMap((g) => [g.away, g.home]),
      menOf = (c) => S.players.filter((p) => p.team === c),
      modelOf = (c, men, more) =>
        teamModel(c, men, { work: w.teams?.[c] ?? null, facts, tiers, questionOf: isQ, ...more }),
      teams = new Map(order.map((c) => [c, modelOf(c, menOf(c))]));
    if (!teams.has(pick)) pick = tryStore(() => localStorage.getItem(TEAM_KEY)) ?? null;
    if (!teams.has(pick)) pick = firstTeam(order, (c) => newsScore(teams.get(c)));
    if (new URLSearchParams(location.search).get("team") !== pick) addressOf(true, pick);
    const here = `${keyNow()}|${pick}`;
    if (flipsFor !== here) flips.clear();
    flipsFor = here;
    const tonight = teams.get(pick),
      can = canWork(w, pick),
      wi = can && flips.size ? whatIfNow(tonight, w, menOf(pick), (rows, more) => modelOf(pick, rows, more)) : null,
      t = wi?.t ?? tonight,
      g = games.find((x) => x.away === pick || x.home === pick),
      home = g?.home === pick,
      gains = wi?.t ? new Map() : gainsNow(t, w), // tonight's "if he sits" lines say nothing true of a what-if
      src = headOf(out);
    const x = {
      colourOf,
      gains: (m) => gains.get(m.id) ?? null,
      head: (m, big = false) => pictureOf((b) => src({ dk_id: m.id }, b), noImage, big),
      flips: can ? flips : null,
      whatif: wi?.words ?? null,
    };
    const marks = Object.fromEntries([...teams].map(([c, m]) => [c, newsMark(m)])),
      b2b = new Set([...teams].flatMap(([c, m]) => (m.b2b ? [c] : [])));
    paint(
      {
        bar: pickerHtml(
          games.map((q) => ({
            teams: [q.away, q.home],
            tip: q.tip ? String(when(q.tip) ?? "").replace(/\s*(PM|AM)?\s*ET$/i, "") : "",
          })),
          marks,
          x,
          b2b,
        ),
        scene: sceneHtml(t, g ? { code: home ? g.away : g.home, home, tip: when(g.tip) } : null, x),
        notes: footHtml(
          [
            ...(wi?.lines ?? []),
            ...(can || w.failed
              ? []
              : ["The Console has no minutes inputs for this team, so no what-if can be worked."]),
            ...footLines(t, {
              why: ans.err ?? (out?.state === "unknown" ? out.why : null),
              chartFailed: w.failed,
              faceless: out ? t.men.filter((m) => !x.head(m)).map((m) => m.name) : [],
            }),
          ],
          marks,
          Boolean(wi?.t),
          b2b,
        ),
      },
      pick,
    );
    preload(order, teams, x);
    settleFive(tonight.changing);
    el.dataset.order = order.join(",");
  }
  /** Redraws once a frame however many events ask: the board redraws its rows on every one. */
  function draw() {
    if (on && !frame) frame = requestAnimationFrame(drawNow);
  }

  // ---------- picking a team ----------
  const addressOf = (v, team) => {
    const q = new URLSearchParams(location.search);
    if (v) {
      q.set("view", "gm");
      if (team) q.set("team", team);
      else q.delete("team");
    } else if (q.get("view") === "gm") {
      q.delete("view");
      q.delete("team");
    }
    const s = q.toString();
    history.replaceState(null, "", s ? `?${s}` : location.pathname);
  };
  function choose(code) {
    if (!code || code === pick) return;
    pick = code;
    tryStore(() => localStorage.setItem(TEAM_KEY, code));
    addressOf(true, code);
    drawNow();
    const top = el.getBoundingClientRect().top; // on a phone, where a team is longer than the screen, the next one is read from its first line
    if (top < 0) window.scrollBy(0, top);
  }
  /** A man's control: flips him to sit, or to play when he is out, and back again. */
  function flip(id) {
    if (!flips.delete(id)) {
      const p = S.players.find((q) => String(q.dk_id) === id);
      if (p) flips.set(id, outFor(p, { engine: true }) ? "plays" : "sits");
    }
    drawNow();
  }
  el.addEventListener("click", (e) => {
    const f = e.target.closest("[data-gm-flip]");
    if (f) {
      e.stopPropagation(); // the card around it opens his player card on a press
      return flip(f.dataset.gmFlip);
    }
    if (e.target.closest("[data-gm-tonight]")) {
      flips.clear();
      return drawNow();
    }
    const b = e.target.closest("[data-gm-team]");
    if (b) choose(b.dataset.gmTeam);
  });
  document.addEventListener("keydown", (e) => {
    if (!on || e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    if (
      e.target.closest?.("input,textarea,select,[contenteditable]") ||
      document.getElementById("card")?.contains(e.target)
    )
      return;
    const order = (el.dataset.order ?? "").split(",").filter(Boolean);
    if (!order.length) return;
    e.preventDefault();
    choose(stepTeam(order, pick, e.key === "ArrowLeft" ? -1 : 1));
  });

  // ---------- the switch ----------
  const light = (b, lit) => {
    b.classList.toggle("on", lit);
    b.setAttribute("aria-pressed", String(lit));
  };
  /** next: the tab of the switch lit on leaving; toList: the list comes back at the place he left it, where another screen opens at its top. */
  function setOn(v, next = "list", toList = true) {
    if (v === on) return;
    on = v;
    document.body.classList.toggle("gm-on", on);
    el.hidden = !on;
    light(btn, on);
    for (const b of sw.querySelectorAll("[data-pv]")) light(b, !on && b.dataset.pv === next);
    if (on) {
      if (S.slate) ask(Boolean(ans.err));
      draw();
      window.scrollTo(0, 0);
    } else {
      flips.clear();
      addressOf(false);
      onClose();
      window.scrollTo(0, toList ? listAt : 0);
    }
  }
  const openGm = (team = null) => {
    if (team && /^[A-Z]{2,4}$/.test(team)) pick = team; // a team asked for by the address; one not playing tonight falls back to the first
    if (on) return choose(team);
    listAt = window.scrollY;
    sw.querySelector('[data-pv="list"]')?.click(); // the Cash ranks, when on, close through their own button
    setOn(true);
  };
  // before the Cash ranks' own listener on the same switch, which then lights its button as if this tab had never been open
  sw.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-gm]")) openGm();
      else if (on && e.target.closest("[data-pv]")) setOn(false);
    },
    true,
  );
  return { draw, on: () => on, open: openGm, close: (toList = true) => setOn(false, "list", toList) };
}
