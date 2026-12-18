// GM Mode's markup (Adam 4:07 PM 12-16: one team at a time, filling the screen): pure strings from gm-model.js and gm-words.js, drawn by gm-view.js and styled by gm.css. A picker row of tonight's games
// as pairs of team logos, and under it one team as a scene: its sentence beside its logo, the five at their positions as the largest thing on the page, a man out standing crossed out behind his
// replacement with his name over him, the Questionable marked with who gains, the bench under the position it plays. Every man opens his player card (data-dk-id) and the team's logo and name its Console
// page (data-card-console), both by board.js's one click handler; a team in the picker or the opponent in the head is data-gm-team, taken by gm-view.js.
import { esc, logo, restDot } from "./board-util.js";
import { TEAM_NAMES } from "./console-depth.js";
import { SEATS, ageOf, backWords, gameOut, onStage, outWords, BACK_FAR } from "./gm-model.js";
import { teamSentences, splitGains } from "./gm-words.js";

/** "Suns", "Trail Blazers": the team's name as it is said. Pure. */
export const nickname = (code) => {
  const full = TEAM_NAMES[code];
  return !full ? code : / Trail Blazers$/.test(full) ? "Trail Blazers" : full.split(" ").at(-1);
};

const CROSS = `<svg class="gm-x" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M8 8L92 92M92 8L8 92"/></svg>`;
const open = (m) => `data-dk-id="${esc(m.id)}" tabindex="0" role="button" title="Open ${esc(m.name)}'s card"`;
// his picture with his team's logo behind it: a man with no picture, or one that does not load (gm-view.js marks it gone), shows the logo. big: the large picture, for the men on the stage
const cut = (m, x, cls = "", big = false) => {
  const src = x.head(m, big);
  return `<span class="gm-cut ${cls}"><span class="gm-lg">${logo(m.team)}</span>${src ? `<img class="cc-hs" src="${esc(src)}" alt="" decoding="async">` : ""}</span>`;
};
/** How wide a word stands in the page's bold face, in ems (Space Grotesk 700, measured; its letter-spacing taken off). Pure. */
export const emOf = (text) =>
  [...text].reduce(
    (n, ch) => n + (/[ijlI' .]/.test(ch) ? 0.27 : /[frt-]/.test(ch) ? 0.43 : /[mwMW]/.test(ch) ? 0.84 : /[szEFLTZJ]/.test(ch) ? 0.56 : 0.61),
    0,
  );
const chipOf = (m) => m.dk.join("/");
// --e the width of the last name in ems, --k the letters of the chip beside it, so gm.css keeps the two on one line by sizing the name alone
const priceOf = (m) => (m.salary === null || m.salary === undefined ? "" : `$${(m.salary / 1000).toFixed(1)}K`);
const wide = (m) => `style="--e:${emOf(m.last).toFixed(2)};--k:${chipOf(m).length + priceOf(m).length}"`;
const chip = (m) =>
  `<span class="gm-dk" title="DraftKings position">${esc(chipOf(m))}</span>${priceOf(m) ? `<span class="gm-sal ${m.salary >= 8000 ? "hi" : m.salary >= 5000 ? "mid" : "lo"}" title="DraftKings salary">${esc(priceOf(m))}</span>` : ""}`;
const name = (m, label = null) =>
  `<span class="gm-nn" ${wide(m)}><u>${esc(m.first)}${label ? ` <small class="${label.cls}">${esc(label.words)}</small>` : ""}</u><span><b>${esc(m.last)}</b>${chip(m)}</span></span>`;
const minutes = (m) =>
  m.min === null
    ? ""
    : `<strong>${m.min}<s>min</s>${m.move ? `<i class="${m.move > 0 ? "up" : "dn"}">${m.move > 0 ? "▲" : "▼"}${Math.abs(m.move)}</i>` : ""}</strong>`;

/** His label's words and look: "Questionable · missed 23", "4th game back", "Fill-in starter"; null with none. */
function labelOf(m) {
  if (m.state === "q") return { cls: "am", words: `Questionable${m.missed >= BACK_FAR ? ` · missed ${m.missed}` : ""}` };
  if (m.state === "back") return { cls: "bk", words: backWords(m) };
  return m.state === "fill" ? { cls: "gr", words: "Fill-in starter" } : null;
}
const stateCls = (m) => (m.state === "back" ? `back age${ageOf(m.back.game)}` : (m.state ?? ""));
const gainLine = (m, x) => {
  const words = m.q ? x.gains(m) : null;
  // one piece a man, so a line breaks between two men and never inside a name that has room
  const pieces = words ? `If he sits: ${words}`.split(/(?<=,) /) : [];
  return words ? `<small class="gm-gain">${pieces.map((w) => `<span>${esc(w)}</span>`).join(" ")}</small>` : "";
};

// ---------- the picker ----------
/** The row of tonight's games, in tip order, each a pair of team buttons. games: [{ teams: [away, home] }]; marks: code -> "out" | "back" | null. The team on show is lit by gm-view.js, so a press changes no markup. */
export function pickerHtml(games, marks, x) {
  const btn = (code) =>
    `<button type="button" class="gm-pk${marks[code] ? ` mk-${marks[code]}` : ""}" data-gm-team="${esc(code)}" style="--c:${esc(x.colourOf(code).t1)}" aria-pressed="false" ` +
    `title="${esc(TEAM_NAMES[code] ?? code)}${marks[code] === "out" ? ": a man is out new tonight" : marks[code] === "back" ? ": a man is back tonight" : ""}">${logo(code)}<b>${esc(code)}</b>${marks[code] ? `<i class="mk"></i>` : ""}</button>`;
  return games.map((g) => `<div class="gm-pg">${g.teams.map(btn).join("")}</div>`).join("");
}

// ---------- the scene ----------
/** The one man out at a seat who stands behind his replacement: a starter who is missing before a big man off the bench (gm-model.js onStage), the biggest of them; everyone else is a line under the position. */
const standsOut = (outs) => outs.find((o) => o.missing) ?? outs.find(onStage) ?? null;

/** How big a man out is, over his name, for the two biggest sizes (gm-model.js sizeOf; Adam 5:24 PM 12-17: a key man crossed out must read as one). */
const bigTag = (o) => (o.size === 1 ? `<i class="gm-big">STAR</i>` : o.size === 2 ? `<i class="gm-big key">KEY PLAYER</i>` : "");
const newTag = (o) => (gameOut(o) === 1 ? `<i class="gm-new">NEW</i> ` : "");
/** The most letters of his reason that fit on one line beside his replacement's head; a star's stands above that head and always keeps to one. */
const WHY_MAX = 17;
/** Why he is out and for how long, over his head: "Knee · 10th game", or "Hamstring" over "3rd game" where one line would reach the replacement's hair. */
function whyHtml(o) {
  const words = outWords(o);
  return o.size > 1 && words.length + (gameOut(o) === 1 ? 4 : 0) > WHY_MAX
    ? `<em class="two">${newTag(o)}${words
        .split(" · ")
        .map((w) => `<span>${esc(w)}</span>`)
        .join("")}</em>`
    : `<em>${newTag(o)}${esc(words)}</em>`;
}

/** A man out on the stage: crossed out, sized by how big he is and coloured by how new it is; and his name and why over his head, drawn last so no replacement's hair covers it. */
const outFigure = (o, x) => `<span class="gm-of" ${open(o)}>${cut(o, x, "", true)}${CROSS}</span>`;
const outCaption = (o) =>
  `<span class="gm-oc" data-dk-id="${esc(o.id)}" ${wide(o)}>${bigTag(o)}<u>${esc(o.first)}</u><b>${esc(o.last)}</b>${whyHtml(o)}</span>`;

/** One seat's picture: the man out behind his replacement, the replacement in front. */
function stageHtml({ man: m }, out, x) {
  const label = m ? labelOf(m) : null;
  return (
    `<div class="gm-stage${out ? ` has-out size${Math.min(out.size, 3)} age${ageOf(gameOut(out))}` : ""}">${out ? outFigure(out, x) : ""}` +
    (m ? `<span class="gm-fg">${cut(m, x, "", true)}</span>` : `<span class="gm-none">No starter named</span>`) +
    `${out ? outCaption(out) : ""}${label ? `<span class="gm-bd ${label.cls}">${esc(label.words)}</span>` : ""}</div>`
  );
}

function starterColumn(s, outs, x, i) {
  const m = s.man;
  return (
    `<div class="gm-col ${m ? stateCls(m) : "none"}" style="--i:${i}" ${m ? open(m) : ""}>${stageHtml(s, standsOut(outs), x)}` +
    `<div class="gm-nb">${m ? name(m) : ""}<span class="gm-ps">${s.seat}</span>${m ? minutes(m) : ""}</div></div>`
  );
}

/** The most letters of first name and reason that stand on one line over an Out man's last name in the bench; a longer reason goes under it. */
const OUT_LINE_MAX = 30;
/** An Out man's line under his position: his face crossed out, his name and why, as hot as the news is new. The why stands beside his first name, as a bench man's label does, so his card is no taller than theirs. */
const outLine = (m, x, row) => {
  const words = outWords(m),
    why = `<em>${newTag(m)}${words
      .split(" · ")
      .map((w) => `<span>${esc(w)}</span>`)
      .join(" · ")}</em>`,
    beside = m.first.length + words.length + (gameOut(m) === 1 ? 5 : 0) <= OUT_LINE_MAX;
  return (
    `<div class="gm-bn gm-ol age${ageOf(gameOut(m))} ${row}" ${open(m)}><span class="gm-th">${cut(m, x)}${CROSS}</span><div class="gm-bt">` +
    `<span class="gm-nn" ${wide(m)}><u>${esc(m.first)}${beside ? ` ${why}` : ""}</u><span><b>${esc(m.last)}</b></span></span>${beside ? "" : why}</div></div>`
  );
};

/** The mark on a fill-in's own line: "Starts if Brown sits", "Starts at PG if Brown sits". fill: { sitter (his name as said), at }. */
const fillWords = (fill) => `Starts${fill.at ? ` at ${fill.at}` : ""} if ${fill.sitter} sits`;
const fillLine = (fill) => (fill ? `<small class="gm-gain"><span>${esc(fillWords(fill))}</span></small>` : "");

const benchMan = (m, x, row, fill = null) =>
  `<div class="gm-bn ${stateCls(m)} ${row}" ${open(m)}><span class="gm-th">${cut(m, x)}</span><div class="gm-bt">${name(m, labelOf(m))}</div>${minutes(m)}${fillLine(fill)}${gainLine(m, x)}</div>`;

/**
 * Where each Questionable starter's fill-in is shown: { fills: Map bench man id -> { sitter, at }, x: the same x with gains(man) giving a starter only what is left of his line }. A fill-in not on the bench cards stays in the starter's line.
 */
function fillsOf(t, x) {
  const fills = new Map(),
    left = new Map(),
    shown = new Map(SEATS.flatMap((seat) => t.bench[seat].map((m) => [m.say, m])));
  for (const { man } of t.five) {
    const words = man?.q ? x.gains(man) : null;
    if (!words) continue;
    const { fills: starts, rest } = splitGains(words),
      kept = [];
    for (const f of starts) {
      const b = shown.get(f.name);
      if (b && !fills.has(b.id)) fills.set(b.id, { sitter: man.say, at: f.at });
      else kept.push(f);
    }
    // a fill-in the cards do not show keeps his words, in the order the line had them
    const piece = (f) => `${f.name} starts${f.at ? ` at ${f.at}` : ""}`;
    left.set(man.id, [...kept.map(piece), ...(rest ? [rest] : [])].join(", ") || null);
  }
  return { fills, x: { ...x, gains: (m) => (left.has(m.id) ? left.get(m.id) : x.gains(m)) } };
}

/** The letters of the longer line when an "If he sits" line breaks in two between two men, at the break that keeps it shortest. */
function halfOf(words) {
  const parts = `If he sits: ${words}`.split(", "),
    cuts = parts.slice(1).map((_, i) => Math.max(parts.slice(0, i + 1).join(", ").length + 1, parts.slice(i + 1).join(", ").length));
  return Math.min(parts.join(", ").length, ...cuts);
}

/** The widths of the five positions, as the screen's share of each: a man out behind his replacement takes more, so both faces are seen, and so does a long name or line, so it stays large. In the rem gm.css writes them at. */
const widthsOf = (t, x, fills) =>
  SEATS.map((seat, i) => {
    const five = t.five[i].man,
      up = standsOut(t.outs[seat]),
      sits = five?.q ? x.gains(five) : null,
      needs = [
        up ? 24 : 18.5,
        five ? emOf(five.last) * 3.05 + chipOf(five).length * 0.69 + 1.2 : 0,
        sits ? halfOf(sits) * 0.69 + 0.5 : 0,
        ...t.outs[seat].filter((m) => m !== up).map((m) => emOf(m.first) * 1.1 + outWords(m).length * 0.56 + (gameOut(m) === 1 ? 10 : 7)),
        ...t.bench[seat].map((m) =>
          Math.max(
            emOf(m.last) * 1.75 + chipOf(m).length * 0.6 + 9.5,
            emOf(m.first) * 1.1 + (labelOf(m)?.words.length ?? 0) * 0.55 + 10.5,
            fills.has(m.id) ? fillWords(fills.get(m.id)).length * 0.69 + 0.5 : 0,
          ),
        ),
      ];
    return `minmax(0,${Math.min(Math.max(...needs), 27).toFixed(1)}fr)`;
  }).join(" ");

/**
 * One team, the whole scene. t: gm-model.js teamModel; opp: { code, home (this team is at home), tip } or null; x: { colourOf(team) -> { t1 }, head(man, big) -> address or null, gains(man) -> the line of who
 * gains if he sits, or null }. Pure.
 */
export function sceneHtml(t, opp, gx) {
  const { fills, x } = fillsOf(t, gx),
    [first, second] = teamSentences(t),
    code = esc(t.code),
    toConsole = `data-card-console="${code}" title="Open the ${esc(nickname(t.code))} in the Console"`;
  // --i: the position's place in the team, by which a phone stacks each man with his own line and bench (gm.css)
  const cols = SEATS.map((seat, i) => starterColumn(t.five[i], t.outs[seat], x, i)).join(""),
    gains = t.five.map((s) => (s.man ? gainLine(s.man, x) : "")),
    under = SEATS.map((seat) => [...t.outs[seat].filter((m) => m !== standsOut(t.outs[seat])), ...t.bench[seat]]),
    // a row with an "If he sits" line under one of its men is held by its top, so every face of the row stays on one line across the team
    top = (k) => (under.some((l) => l[k] && ((l[k].q && x.gains(l[k])) || fills.has(l[k].id))) ? "top" : ""),
    lines = under.map((l) => l.map((m, k) => (m.out ? outLine(m, x, top(k)) : benchMan(m, x, top(k), fills.get(m.id)))));
  // --rows: the tallest column of the bench, so a short bench is drawn larger and a long one leaves the five their room
  const rows = Math.max(1, ...lines.map((l) => l.length)),
    // the starters' "If he sits" lines have a row of their own, so the bench starts on one line across the team; with no bench man under any of them they stand in the bench's own row
    ownRow = gains.some((g, i) => g && lines[i].length),
    below =
      (ownRow ? gains.map((g, i) => `<div class="gm-gc" style="--i:${i}">${g}</div>`).join("") : "") +
      lines.map((l, i) => `<div class="gm-bc" style="--i:${i}">${ownRow ? "" : gains[i]}${l.join("")}</div>`).join("");
  return (
    `<section class="gm-sc" style="--c:${esc(x.colourOf(t.code).t1)};--c2:${esc(x.colourOf(t.code).g2 ?? x.colourOf(t.code).t2 ?? x.colourOf(t.code).t1)};--rows:${rows};--cols:${widthsOf(t, x, fills)}"><span class="gm-abc" aria-hidden="true">${esc(t.code)}</span><span class="gm-wm" aria-hidden="true">${logo(t.code)}</span><header>` +
    `<button type="button" class="gm-tl" ${toConsole} tabindex="-1" aria-hidden="true">${logo(t.code)}</button>` +
    `<div class="gm-say"><button type="button" class="gm-tm" ${toConsole}><h2>${esc(nickname(t.code))}</h2>${t.b2b ? restDot({ team: t.code, rest_b2b2nd: true }) : ""}</button>` +
    `${first ? `<b>${esc(first)}</b>` : ""}${second ? `<span>${esc(second)}</span>` : ""}</div>` +
    (opp
      ? `<button type="button" class="gm-vs" data-gm-team="${esc(opp.code)}" title="Show the ${esc(nickname(opp.code))}"><span><small>${opp.home ? "vs" : "at"}</small><b>${esc(nickname(opp.code))}</b>${opp.tip ? `<em>${esc(opp.tip)}</em>` : ""}</span>${logo(opp.code)}</button>`
      : "") +
    `</header><div class="gm-five">${cols}</div><div class="gm-below">${below}</div></section>`
  );
}

/** The last line of the screen: what the marks mean (the blue dot only on a night one is in the row), and beside it what could not be read or counted of the team on show. It has its own room, so it covers nobody. marks: the picker's. Pure. */
export const footHtml = (lines, marks) =>
  `<p class="gm-key"><span><i class="mk"></i>new out tonight</span>` +
  (Object.values(marks).includes("back") ? `<span><i class="mk bk"></i>back tonight</span>` : "") +
  `<span><i class="b2bdot b2b2"></i>second night in a row</span><span><i class="up">▲</i><i class="dn">▼</i>minutes against his usual</span></p>` +
  (lines.length ? `<p class="gm-note">${lines.map(esc).join(" ")}</p>` : "");
