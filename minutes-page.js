// The minutes page (/minutes; Adam's yes 12-26): pick a team and a man and see what drives tonight's minutes, each either/or the code asked and what it added. Its data is read from the board's own routes
// on every load, and again when a pull or a lineup read moves the slate's stamp, so the public site (site-src/static-api.js answers the same routes) shows it too. board/minutes-why.js makes the data.
import { whyData, gamesOf } from "./minutes-why.js?v=0865d7a27969";
import { pickSlate } from "./slate-refresh.js?v=0865d7a27969";
import { teamColors } from "./teams.js?v=0865d7a27969";
import { logo } from "./board-util.js?v=0865d7a27969";

const $ = (i) => document.getElementById(i),
  E = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    ),
  f = (v) => (v === null || v === undefined ? "" : Number(v).toFixed(1)),
  ET = { timeZone: "America/New_York" };
/** How often the page looks whether the slate has moved. */
const STAMP_MS = 60_000;

const S = { slate: null, data: null, games: null, gamesWhy: "", stamp: null, team: null, man: null, pick: null };

async function api(path) {
  const r = await fetch(path, { cache: "no-store" });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(body?.error?.message ?? body?.message ?? `the app answered ${r.status}`);
  return body;
}

const stampOf = async (slate) => JSON.stringify(await api(`/api/slate/${encodeURIComponent(slate)}/pull-stamp`));

function tick() {
  const n = new Date(),
    [time, half] = n
      .toLocaleTimeString("en-US", { ...ET, hour: "numeric", minute: "2-digit", second: "2-digit" })
      .split(/\s/);
  $("mwClock").innerHTML = `${E(time)} <small>${E(half)} ET</small>`;
  $("mwDay").textContent = n.toLocaleDateString("en-US", { ...ET, weekday: "long", month: "long", day: "numeric" });
}

async function load() {
  if (!S.slate) {
    const { slates } = await api("/api/slates");
    if (!slates.length) throw new Error("No slates in the archive yet.");
    S.slate = pickSlate(slates, new URLSearchParams(location.search).get("slate"));
  }
  const at = `/api/slate/${encodeURIComponent(S.slate)}`;
  const stamp = await stampOf(S.slate);
  const [slate, console_] = await Promise.all([api(at), api(`${at}/console`)]);
  const games = await api(`${at}/why-games`).catch((e) => ({ state: "unknown", why: e.message, men: {} }));
  S.data = whyData({ slate, inputs: console_.inputs });
  S.games = games.men;
  S.gamesWhy = games.state === "ok" ? "" : games.why;
  S.stamp = stamp;
  const pulled = Date.parse(slate.as_of?.pull_started ?? "");
  $("mwMade").textContent = `Tonight's slate, straight from the app's minutes code.${
    Number.isNaN(pulled)
      ? ""
      : ` Pulled ${new Date(pulled).toLocaleString("en-US", { ...ET, weekday: "short", hour: "numeric", minute: "2-digit" })} ET.`
  }`;
  $("mwBack").href = `./?slate=${encodeURIComponent(S.slate)}`;
  draw();
}

const teamNow = () => S.data.teams.find((t) => t.code === S.team) ?? S.data.teams[0];
const manNow = (t) => t.men.find((m) => m.id === S.man) ?? t.men[0];
const colour = (code) => teamColors(code).t1;

function draw() {
  const team = teamNow();
  const why = [
    ...S.data.skipped.map((s) => `${s.code}: the minutes could not be worked (${s.why}).`),
    ...(S.gamesWhy ? [`The games behind each number could not be read: ${S.gamesWhy}`] : []),
    ...(team?.notes ?? []),
  ];
  $("mwFoot").innerHTML = why.map((n) => `<p>${E(n)}</p>`).join("");
  if (!team) {
    $("mwMen").innerHTML = "<h3>No team's minutes could be worked</h3>";
    $("mwTeams").innerHTML = "";
    $("mwBandBox").hidden = true;
    $("mwPanel").hidden = true;
    return;
  }
  S.team = team.code;
  document.body.style.setProperty("--t", colour(team.code));
  const games = [...new Set(S.data.teams.map((t) => t.game))];
  $("mwTeams").innerHTML = games
    .map(
      (g) =>
        `<div class="mw-gm">${g
          .split("@")
          .map(
            (c) =>
              `<button data-team="${E(c)}" style="--c:${colour(c)}" aria-pressed="${c === team.code}">${logo(c)}${E(c)}</button>`,
          )
          .join("")}</div>`,
    )
    .join("");
  const df = team.sum - team.target,
    open = team.outs.filter((o) => o.open),
    none = team.outs.filter((o) => !o.open);
  $("mwBandBox").hidden = false;
  $("mwBand").innerHTML =
    `<div class="mw-row"><h2>${logo(team.code)}${E(team.code)} vs ${logo(team.opp)}${E(team.opp)}</h2><span>${E(team.game)}</span></div>` +
    `<p class="mw-facts">The model starts with <b>${team.counted} men</b> who could play. Their own numbers add up to <b>${f(team.sum)}</b>, so the model ${
      df > 0.05
        ? `has to <b class="dn">cut ${f(df)}</b>`
        : df < -0.05
          ? `has to <b class="up">add ${f(-df)}</b>`
          : "changes nothing"
    }.</p>` +
    (team.outs.length
      ? `<div class="mw-outs">${open.map((o) => `<span>${E(o.n)} out, leaves ${f(o.u)}</span>`).join("")}${none
          .map((o) => `<span><s>${E(o.n)}</s> out, changes nothing</span>`)
          .join("")}</div>`
      : "");
  list($("mwFind").value);
  panel();
}

const row = (m, t) =>
  `<button class="mw-man" data-man="${E(m.id)}" data-team="${E(t.code)}" aria-pressed="${m === manNow(teamNow())}">${logo(t.code)}<i>${E(m.pos)}</i><span><em>${E(m.n)}</em><u style="--w:${Math.min(100, ((m.live ?? 0) / 40) * 100)}%"></u></span><span class="mw-num">${m.live === null ? "-" : f(m.live)}</span></button>`;

function list(typed) {
  const k = typed.trim().toLowerCase(),
    team = teamNow();
  if (k) {
    const hit = S.data.teams
      .flatMap((t) => t.men.filter((m) => m.n.toLowerCase().includes(k)).map((m) => [m, t]))
      .slice(0, 14);
    $("mwMen").innerHTML =
      `<h3>${hit.length ? "Found" : "Nobody by that name tonight"}</h3><div class="mw-men">${hit.map(([m, t]) => row(m, t)).join("")}</div>`;
    return;
  }
  const five = team.men.filter((m) => m.starts),
    bench = team.men.filter((m) => !m.starts && (m.live ?? 0) > 0),
    zero = team.men.filter((m) => !m.starts && !((m.live ?? 0) > 0));
  $("mwMen").innerHTML = [
    ["Starters", five],
    ["Bench", bench],
    ["At 0", zero],
  ]
    .filter(([, l]) => l.length)
    .map(
      ([h, l]) =>
        `<h3>${h} <span class="mw-num">${h === "At 0" ? "" : f(l.reduce((s, m) => s + (m.live ?? 0), 0))}</span></h3><div class="mw-men">${l.map((m) => row(m, team)).join("")}</div>`,
    )
    .join("");
}

const step = (s) => {
  const d = s.delta === null || s.delta === undefined ? null : Math.round(s.delta * 10) / 10;
  const change = d === null ? "" : d === 0 ? "0" : `${d > 0 ? "+" : "−"}${f(Math.abs(d))}`;
  return `<div class="mw-st"><div><h4>${E(s.q)}</h4><div class="mw-opt">${s.o
    .map((x, i) => `<span class="${i === s.on ? "on" : ""}">${E(x)}</span>`)
    .join(
      "",
    )}</div>${s.why ? `<p>${E(s.why)}</p>` : ""}</div><div class="mw-d mw-num ${d > 0 ? "up" : d < 0 ? "dn" : "no"}">${change}</div><div class="mw-v mw-num">${f(s.to)}</div></div>`;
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

function panel() {
  const team = teamNow(),
    man = manNow(team);
  $("mwPanel").hidden = !man;
  if (!man) return;
  S.man = man.id;
  const games = gamesOf(S.games?.[man.bbr], man.figure, team.code),
    most = 48;
  $("mwPanel").innerHTML =
    `<div class="mw-top"><div><h2>${logo(team.code)}${E(man.n)}</h2><p>${E([team.code, man.pos, man.sal ? `$${Number(man.sal).toLocaleString("en-US")}` : ""].filter(Boolean).join(", "))}</p>${man.flag ? `<span class="mw-bad">${E(man.flag)}</span>` : ""}</div><div class="mw-big"><span class="mw-num">${man.live === null ? "-" : f(man.live)}</span><span>minutes tonight</span></div></div>` +
    (man.missing ? `<p class="mw-note">${E(man.missing)}</p>` : "") +
    `<div class="mw-head3"><span>What the model asked, and what it answered</span><span>Change</span><span>Minutes</span></div>` +
    man.steps.map(step).join("") +
    `<h3 class="mw-gh">The games behind his number</h3>` +
    (games.length
      ? `<p class="mw-note">Solid games count toward it, and brighter ones count more. Tap a game.</p><div class="mw-bars">${games
          .map(
            (g, i) =>
              `<button data-game="${i}" class="${g.weight > 0 ? "" : "off"} ${g.started ? "" : "bench"}" aria-pressed="${S.pick === i}" aria-label="${E(`${day(g.date)} ${g.opp}, ${g.min} minutes`)}"><small>${g.sat ? "–" : Math.round(g.min)}</small><b style="height:${(g.min / most) * 82}%;opacity:${g.weight > 0 ? Math.min(1, 0.3 + g.weight * 5) : 0.75}"></b></button>`,
          )
          .join(
            "",
          )}</div><div class="mw-key"><span><i></i>Started</span><span><i style="background:var(--mu)"></i>Off the bench</span><span><i style="background:none;border:0.09375rem dashed var(--mu)"></i>Not counted</span></div><p class="mw-one">${E(gameLine(games[S.pick], team))}</p>`
      : `<p class="mw-note">No games of his to show.</p>`);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || !S.data) return;
  if (b.dataset.game !== undefined) {
    S.pick = S.pick === +b.dataset.game ? null : +b.dataset.game;
    panel();
    return;
  }
  if (!b.dataset.team) return;
  S.team = b.dataset.team;
  S.man = b.dataset.man ?? null;
  S.pick = null;
  $("mwFind").value = "";
  draw();
  if (b.dataset.man && window.innerWidth <= 1000) $("mwPanel").scrollIntoView({ block: "start" });
});
$("mwFind").addEventListener("input", (e) => {
  if (S.data) list(e.target.value);
});

const failed = (e) => {
  $("mwMade").textContent = `The minutes could not be read: ${e.message}. The page tries again in a minute.`;
};

tick();
setInterval(tick, 1000);
load().catch(failed);
setInterval(async () => {
  try {
    if (!S.data || (await stampOf(S.slate)) !== S.stamp) await load();
  } catch (e) {
    failed(e);
  }
}, STAMP_MS);
