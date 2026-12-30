// The Minutes screen (Adam's yes 12-26; a screen of the app since 12-28): pick a team and a man and see what drives tonight's minutes, each either/or the code asked and what it added. Its own screen
// beside Scenario and Log (board.js wires the button and ?view=minutes). It reads the board's own routes on show, on a slate change and after each pull the app takes in, so the public site
// (site-src/static-api.js answers the same routes) shows it too. board/minutes-why.js makes the data. Nothing here writes.
import { whyData, gamesOf } from "./minutes-why.js?v=24eac2766f8a";
import { esc, logo, money } from "./board-util.js?v=24eac2766f8a";
import { WAIT_LINE } from "./wait-fetch.js?v=24eac2766f8a";

/** Where the list and the man's panel stand one over the other (minutes.css). */
const STACKED = "(max-width:899px)";
/** The minutes a full-height bar stands for in the games behind his number. */
const MOST = 48;

const f = (v) => (v === null || v === undefined ? "" : Number(v).toFixed(1));

/** The screen's fixed parts, made once so the search box keeps its text and its focus. */
const SHELL = `<div class="mw-panel"><div class="mw-bar"><input class="search mw-find" type="search" placeholder="Find any player" aria-label="Find any player" autocomplete="off"><div class="mw-teams tchips"></div></div><div class="mw-band" hidden></div><div class="mw-main"><nav class="mw-list"></nav><article class="mw-man-panel" hidden></article></div><div class="mw-foot"></div></div>`;

const part = (c, name) => c.el.querySelector(`.mw-${name}`);
const teamNow = (c) => c.data.teams.find((t) => t.code === c.team) ?? c.data.teams[0];
const manNow = (c, t) => t.men.find((m) => m.id === c.man) ?? t.men[0];

/** The one line that stands for the screen while there is nothing to draw, or that says a later read failed. */
function failHtml(err) {
  return `<div class="mw-empty">The minutes could not be read: ${esc(err)} <button type="button" class="chip" data-mwretry>Try again</button></div>`;
}

function draw(c) {
  if (!c.on) return;
  if (!c.data) {
    c.built = false;
    c.el.innerHTML = `<div class="mw-panel">${c.err ? failHtml(c.err) : `<div class="mw-empty">Loading ${esc(c.slate ?? "")}...${c.waiting ? ` ${esc(WAIT_LINE)}` : ""}</div>`}</div>`;
    return;
  }
  if (!c.built) {
    c.el.innerHTML = SHELL;
    part(c, "find").value = c.q;
    c.built = true;
  }
  const team = teamNow(c);
  const why = [
    ...c.data.skipped.map((s) => `${s.code}: the minutes could not be worked (${s.why}).`),
    ...(c.gamesWhy ? [`The games behind each number could not be read: ${c.gamesWhy}`] : []),
    ...(team?.notes ?? []),
  ];
  part(c, "foot").innerHTML = `${c.err ? failHtml(c.err) : ""}${why.map((n) => `<p>${esc(n)}</p>`).join("")}`;
  part(c, "band").hidden = !team;
  if (!team) {
    part(c, "list").innerHTML = `<h3>No team's minutes could be worked</h3>`;
    part(c, "teams").innerHTML = "";
    part(c, "man-panel").hidden = true;
    return;
  }
  c.team = team.code;
  const games = [...new Set(c.data.teams.map((t) => t.game))];
  part(c, "teams").innerHTML = games
    .map(
      (g) =>
        `<span class="mw-gm">${g
          .split("@")
          .map(
            (code) =>
              `<button type="button" class="chip tchip${code === team.code ? " on" : ""}" data-team="${esc(code)}" aria-pressed="${code === team.code}">${logo(code, "xs")}${esc(code)}</button>`,
          )
          .join("")}</span>`,
    )
    .join("");
  const open = team.outs.filter((o) => o.open),
    none = team.outs.filter((o) => !o.open);
  part(c, "band").innerHTML =
    `<div class="mw-row"><h2>${logo(team.code, "xs")}${esc(team.code)} vs ${logo(team.opp, "xs")}${esc(team.opp)}</h2><span class="mw-mu">${esc(team.game)}</span>` +
    `<p>The model starts with <b>${team.counted} men</b> who could play. ${esc(team.facts).replace(/\d+\.\d/g, "<b>$&</b>")}</p></div>` +
    (team.outs.length
      ? `<div class="mw-outs">${open.map((o) => `<span>${esc(o.n)} out, leaves ${f(o.u)}</span>`).join("")}${none
          .map((o) => `<span><s>${esc(o.n)}</s> out, changes nothing</span>`)
          .join("")}</div>`
      : "");
  list(c);
  panel(c);
}

const row = (c, m, t) => {
  const on = m === manNow(c, teamNow(c));
  return `<button type="button" class="mw-man${on ? " on" : ""}" data-man="${esc(m.id)}" data-team="${esc(t.code)}" aria-pressed="${on}">${logo(t.code, "xs")}<i>${esc(m.pos)}</i><span><em>${esc(m.n)}</em><u style="--w:${Math.min(100, ((m.live ?? 0) / 40) * 100)}%"></u></span><span class="mw-num">${m.live === null ? "-" : f(m.live)}</span></button>`;
};

function list(c) {
  const k = c.q.trim().toLowerCase(),
    team = teamNow(c);
  if (!team) return;
  if (k) {
    const hit = c.data.teams
      .flatMap((t) => t.men.filter((m) => m.n.toLowerCase().includes(k)).map((m) => [m, t]))
      .slice(0, 14);
    part(c, "list").innerHTML =
      `<h3>${hit.length ? "Found" : "Nobody by that name tonight"}</h3><div class="mw-men">${hit.map(([m, t]) => row(c, m, t)).join("")}</div>`;
    return;
  }
  const five = team.men.filter((m) => m.starts),
    bench = team.men.filter((m) => !m.starts && (m.live ?? 0) > 0),
    zero = team.men.filter((m) => !m.starts && !((m.live ?? 0) > 0));
  part(c, "list").innerHTML = [
    ["Starters", five],
    ["Bench", bench],
    ["At 0", zero],
  ]
    .filter(([, l]) => l.length)
    .map(
      ([h, l]) =>
        `<h3>${h} <span class="mw-num">${h === "At 0" ? "" : f(l.reduce((s, m) => s + (m.live ?? 0), 0))}</span></h3><div class="mw-men">${l.map((m) => row(c, m, team)).join("")}</div>`,
    )
    .join("");
}

const step = (s) => {
  const d = s.delta === null || s.delta === undefined ? null : Math.round(s.delta * 10) / 10;
  const change = d === null ? "" : d === 0 ? "0" : `${d > 0 ? "+" : "−"}${f(Math.abs(d))}`;
  return `<div class="mw-st"><div><h4>${esc(s.q)}</h4><div class="mw-opt">${s.o
    .map((x, i) => `<span class="${i === s.on ? "on" : ""}">${esc(x)}</span>`)
    .join(
      "",
    )}</div>${s.why ? `<p>${esc(s.why)}</p>` : ""}</div><div class="mw-num ${d > 0 ? "up" : d < 0 ? "dn" : "mw-mu"}">${change}</div><div class="mw-num">${f(s.to)}</div></div>`;
};

const day = (date) => date.slice(5);

function gameLine(g, team) {
  if (!g) return "";
  const who = `${day(g.date)} ${g.team !== team.code ? `for ${g.team} ` : ""}vs ${g.opp}`;
  if (g.sat) return `${who}: the coach sat him.`;
  const said = `${who}: ${f(g.min)} minutes ${g.started ? "as a starter" : "off the bench"}, ${g.margin > 0 ? "won" : "lost"} by ${Math.abs(g.margin)}.`;
  return `${said} ${
    g.weight > 0
      ? `Counts for ${Math.round(g.weight * 100)}% of his number.`
      : g.why
        ? `Left out: ${g.why}.`
        : "Not counted for tonight."
  }`;
}

function panel(c) {
  const team = teamNow(c),
    man = team && manNow(c, team),
    el = part(c, "man-panel");
  el.hidden = !man;
  if (!man) return;
  c.man = man.id;
  const games = gamesOf(c.games?.[man.bbr], man.figure, team.code);
  const who = [team.code, man.pos, man.sal ? money(man.sal) : ""].filter(Boolean).join(", ");
  el.innerHTML =
    `<div class="mw-top"><h2>${logo(team.code, "xs")}${esc(man.n)}</h2><span class="mw-mu">${esc(who)}</span>${man.flag ? `<span class="mw-bad">${esc(man.flag)}</span>` : ""}<span class="mw-tonight"><b class="mw-num">${man.live === null ? "-" : f(man.live)}</b> minutes tonight</span></div>` +
    (man.missing ? `<p class="mw-note">${esc(man.missing)}</p>` : "") +
    `<div class="mw-head3"><span>What the model asked, and what it answered</span><span>Change</span><span>Minutes</span></div>` +
    man.steps.map(step).join("") +
    `<h3 class="mw-gh">The games behind his number</h3>` +
    (games.length
      ? `<p class="mw-note">Solid games count toward it, and brighter ones count more. Tap a game.</p><div class="mw-bars">${games
          .map(
            (g, i) =>
              `<button type="button" data-game="${i}" class="${g.weight > 0 ? "" : "off"} ${g.started ? "" : "bench"}" aria-pressed="${c.pick === i}" aria-label="${esc(`${day(g.date)} ${g.opp}, ${g.min} minutes`)}"><small>${g.sat ? "–" : Math.round(g.min)}</small><b style="height:${(g.min / MOST) * 82}%;opacity:${g.weight > 0 ? Math.min(1, 0.3 + g.weight * 5) : 0.75}"></b></button>`,
          )
          .join(
            "",
          )}</div><div class="mw-key"><span><i class="s"></i>Started</span><span><i class="b"></i>Off the bench</span><span><i class="x"></i>Not counted</span></div><p class="mw-one">${esc(gameLine(games[c.pick], team))}</p>`
      : `<p class="mw-note">No games of his to show.</p>`);
}

function onClick(c, e) {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.mwretry !== undefined) {
    c.err = null;
    draw(c);
    load(c);
    return;
  }
  if (!c.data) return;
  if (b.dataset.game !== undefined) {
    c.pick = c.pick === +b.dataset.game ? null : +b.dataset.game;
    panel(c);
    return;
  }
  if (!b.dataset.team) return;
  c.team = b.dataset.team;
  c.man = b.dataset.man ?? null;
  c.pick = null;
  c.q = "";
  part(c, "find").value = "";
  draw(c);
  if (b.dataset.man && window.matchMedia(STACKED).matches) part(c, "man-panel").scrollIntoView({ block: "start" });
}

/** Reads the slate, the Console's inputs and the games behind each number; the team and man he has on show stay. */
async function load(c) {
  const slate = c.slate,
    gen = (c.gen = (c.gen ?? 0) + 1);
  if (!slate) return;
  // Only a first read waits for a restarting app; the wait ends when he leaves the screen or the slate, or a newer read starts
  const wait = c.data
    ? undefined
    : {
        current: () => c.on && slate === c.slate && gen === c.gen,
        say: () => {
          c.waiting = true;
          draw(c);
        },
      };
  c.waiting = false;
  try {
    const at = `/api/slate/${encodeURIComponent(slate)}`;
    const [board, console_] = await Promise.all([
      c.api(at, wait && { wait }),
      c.api(`${at}/console`, wait && { wait }),
    ]);
    const games = await c.api(`${at}/why-games`).catch((e) => ({ state: "unknown", why: e.message, men: {} }));
    if (slate !== c.slate || gen !== c.gen) return;
    Object.assign(c, {
      data: whyData({ slate: board, inputs: console_.inputs }),
      games: games.men,
      gamesWhy: games.state === "ok" ? "" : games.why,
      err: null,
    });
  } catch (e) {
    if (slate !== c.slate || gen !== c.gen) return; // a read a newer one replaced says nothing
    c.err = e.message;
  }
  c.waiting = false;
  draw(c);
}

/** deps: { el, api (the board's fetch helper) }. Returns { show(slate), hide(), isOn(), setSlate(slate), refresh() }. */
export function createMinutesTab({ el, api }) {
  const fresh = () => ({ data: null, games: null, gamesWhy: "", err: null, team: null, man: null, pick: null, q: "" });
  const c = { el, api, on: false, built: false, slate: null, ...fresh() };
  el.addEventListener("click", (e) => onClick(c, e));
  el.addEventListener("input", (e) => {
    if (!c.data || !e.target.matches(".mw-find")) return;
    c.q = e.target.value;
    list(c);
  });
  const setSlate = (slate) => {
    if (slate === c.slate) return false;
    Object.assign(c, { slate, built: false, ...fresh() });
    return true;
  };
  return {
    show(slate) {
      c.on = true;
      el.hidden = false;
      setSlate(slate);
      if (!c.data) c.err = null; // an error from an earlier visit is not shown while this one reads
      draw(c);
      return load(c);
    },
    hide() {
      c.on = false;
      el.hidden = true;
    },
    isOn: () => c.on,
    setSlate(slate) {
      if (setSlate(slate) && c.on) {
        draw(c);
        load(c);
      }
    },
    refresh: () => (c.on ? load(c) : Promise.resolve()),
  };
}
