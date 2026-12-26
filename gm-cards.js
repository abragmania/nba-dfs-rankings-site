// GM Mode's markup (Adam 4:07 PM 12-16: one team at a time, filling the screen): pure strings from gm-model.js and gm-words.js, drawn by gm-view.js and styled by gm.css. A picker row of tonight's games
// as pairs of team logos, and under it one team as a scene: its sentence beside its logo, the five at their positions as the largest thing on the page, a man out standing crossed out behind his
// replacement with his name over him, the Questionable marked with who gains, the bench under the position it plays. Every man opens his player card (data-dk-id) and the team's logo and name its Console
// page (data-card-console), both by board.js's one click handler; a team in the picker or the opponent in the head is data-gm-team, taken by gm-view.js.
import { esc, logo, restDot } from "./board-util.js?v=23b115721437";
import { TEAM_NAMES } from "./console-depth.js?v=23b115721437";
import { SEATS, ageOf, backWords, gameOut, onStage, outWords, BACK_FAR } from "./gm-model.js?v=23b115721437";
import { teamSentences, splitGains } from "./gm-words.js?v=23b115721437";

/** "Suns", "Trail Blazers": the team's name as it is said. Pure. */
export const nickname = (code) => {
  const full = TEAM_NAMES[code];
  return !full ? code : / Trail Blazers$/.test(full) ? "Trail Blazers" : full.split(" ").at(-1);
};

const CROSS = `<svg class="gm-x" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M8 8L92 92M92 8L8 92"/></svg>`;
const open = (m) => `data-dk-id="${esc(m.id)}" tabindex="0" role="button" title="Open ${esc(m.name)}'s card"`;
/** The small control that flips him to sit, or to play when he is out, and back. x.flips: id -> "sits" | "plays", the men flipped; null or absent: no what-if can be worked here, so no control. */
function flipBtn(m, x, cls = "") {
  if (!x.flips) return "";
  if (m.out && !x.flips.has(m.id)) return ""; // no Play button on any man out (Adam 6:08 and 6:13 PM 12-22)
  const set = x.flips.has(m.id),
    words = set ? "Undo" : "Sit", // the same word for a Questionable man (Adam 6:11 PM 12-22)
    title = set
      ? `Put ${m.name} back as he is tonight`
      : `See the minutes with ${m.name} ${m.out ? "playing" : "sitting"}`;
  return `<button type="button" class="gm-flip${cls}${set ? " gm-shown" : ""}" data-gm-flip="${esc(m.id)}" title="${esc(title)}">${words}</button>`;
}
// his picture with his team's logo behind it: a man with no picture, or one that does not load (gm-view.js marks it gone), shows the logo. big: the large picture, for the men on the stage
const cut = (m, x, cls = "", big = false) => {
  const src = x.head(m, big);
  return `<span class="gm-cut ${cls}"><span class="gm-lg">${logo(m.team)}</span>${src ? `<img class="cc-hs" src="${esc(src)}" alt="" decoding="async">` : ""}</span>`;
};
/** How wide a word stands in the page's bold face, in ems (Space Grotesk 700, measured; its letter-spacing taken off). Pure. */
export const emOf = (text) =>
  [...text].reduce(
    (n, ch) =>
      n +
      (/[ijlI' .]/.test(ch)
        ? 0.27
        : /[frt-]/.test(ch)
          ? 0.43
          : /[mwMW]/.test(ch)
            ? 0.84
            : /[szEFLTZJ]/.test(ch)
              ? 0.56
              : 0.61),
    0,
  );
const chipOf = (m) => m.dk.join("/");
// --e the width of the last name in ems, --k the letters of the chip beside it, so gm.css keeps the two on one line by sizing the name alone;
// --fe the first name's width, for the narrow card where his minutes stand beside it
const priceOf = (m) => (m.salary === null || m.salary === undefined ? "" : `$${(m.salary / 1000).toFixed(1)}K`);
const wide = (m) =>
  `style="--e:${emOf(m.last).toFixed(2)};--fe:${emOf(m.first).toFixed(2)};--k:${chipOf(m).length + priceOf(m).length}"`;
const chip = (m) =>
  `<span class="gm-dk" title="DraftKings position">${esc(chipOf(m))}</span>${priceOf(m) ? `<span class="gm-sal" title="DraftKings salary">${esc(priceOf(m))}</span>` : ""}`;
/** The hover on a Questionable man's label: why his odds are what they are (q-odds.js oddsHover); "" on any other label. */
const hoverOf = (label) => (label.hover ? ` title="${esc(label.hover)}"` : "");
const name = (m, label = null) =>
  `<span class="gm-nn" ${wide(m)}><u>${esc(m.first)}${label ? ` <small class="${label.cls}"${hoverOf(label)}>${esc(label.words)}</small>` : ""}</u><span><b>${esc(m.last)}</b>${chip(m)}</span></span>`;
/** What a what-if's flips do to his minutes, "+6" or "−4" in a filled mark; nothing for a man they do not move. */
const deltaHtml = (m) =>
  m.delta
    ? `<i class="gm-d ${m.delta > 0 ? "plus" : "minus"}" title="${m.min} minutes, ${m.min - m.delta} tonight">${m.delta > 0 ? "+" : "−"}${Math.abs(m.delta)}</i>`
    : "";
const minutes = (m) =>
  m.min === null
    ? ""
    : `<strong>${m.min}<s>min</s>${m.move ? `<i class="${m.move > 0 ? "up" : "dn"}">${m.move > 0 ? "▲" : "▼"}${Math.abs(m.move)}</i>` : ""}${deltaHtml(m)}</strong>`;

/** His label's words and look: "Questionable · missed 23", "4th game back", "Fill-in starter"; null with none. */
function labelOf(m) {
  if (m.state === "q") {
    // just the Q tag ("Q/P 80%", or "Q" with no odds), always amber so it never reads like a green Fill-in starter (Adam 6:08-6:09 PM 12-22)
    const tag = m.q?.text ?? "Q";
    return { cls: "am", words: `${tag}${m.missed >= BACK_FAR ? ` · missed ${m.missed}` : ""}`, hover: m.q?.hover };
  }
  if (m.state === "back") return { cls: "bk", words: backWords(m) };
  if (m.state === "plays") return { cls: "bk", words: "Plays" };
  return m.state === "fill" ? { cls: "gr", words: "Fill-in starter" } : null;
}
const stateCls = (m) => (m.state === "back" ? `back age${ageOf(m.back.game)}` : (m.state ?? ""));

// ---------- the picker ----------
/** The row of tonight's games, in tip order, each a pair of team buttons. games: [{ teams: [away, home] }]; marks: code -> "out" | "back" | null. The team on show is lit by gm-view.js, so a press changes no markup. */
export function pickerHtml(games, marks, x) {
  const btn = (code) =>
    `<button type="button" class="gm-pk${marks[code] ? ` mk-${marks[code]}` : ""}" data-gm-team="${esc(code)}" style="--c:${esc(x.colourOf(code).t1)}" aria-pressed="false" ` +
    `title="${esc(TEAM_NAMES[code] ?? code)}${marks[code] === "out" ? ": a man is out new tonight" : marks[code] === "back" ? ": a man is back tonight" : ""}">${logo(code)}<b>${esc(code)}</b>${marks[code] ? `<i class="mk"></i>` : ""}</button>`;
  // the start time sits small between the two teams (Adam 5:27 PM 12-23)
  return games
    .map(
      (g) =>
        `<div class="gm-pg">${btn(g.teams[0])}${g.tip ? `<small class="gm-pt">${esc(g.tip)}</small>` : ""}${btn(g.teams[1])}</div>`,
    )
    .join("");
}

// ---------- the scene ----------
/** The one man out at a seat who stands behind his replacement: a starter who is missing before a big man off the bench (gm-model.js onStage), the biggest of them; everyone else is a line under the position. */
const standsOut = (outs) => outs.find((o) => o.missing) ?? outs.find(onStage) ?? null;

/** How big a man out is, over his name, for the two biggest sizes (gm-model.js sizeOf; Adam 5:24 PM 12-17: a key man crossed out must read as one). */
// Sits just above his own name, so it reads as his (Adam 5:59 PM 12-22: alone in the card's corner it looked like the starter's).
const bigTag = (o) =>
  o.size === 1 ? `<i class="gm-big">STAR OUT</i>` : o.size === 2 ? `<i class="gm-big key">KEY PLAYER OUT</i>` : "";
const newTag = (o) => (gameOut(o) === 1 ? `<i class="gm-new">NEW</i> ` : "");
/** The most letters of his reason that fit on one line over his chest or beside his replacement's head. */
const WHY_MAX = 17;
/** Why he is out and for how long, over his head: "Knee · 10th game", or "Hamstring" over "3rd game" where one line would reach the replacement's hair. */
function whyHtml(o) {
  const words = outWords(o);
  return words.length + (gameOut(o) === 1 ? 4 : 0) > WHY_MAX
    ? `<em class="two">${newTag(o)}${words
        .split(" · ")
        .map((w) => `<span>${esc(w)}</span>`)
        .join("")}</em>`
    : `<em>${newTag(o)}${esc(words)}</em>`;
}

/** A man out on the stage: crossed out, sized by how big he is and coloured by how new it is; and his name and why over his head, drawn last so no replacement's hair covers it. */
const outFigure = (o, x) => `<span class="gm-of" ${open(o)}>${cut(o, x, "", true)}${CROSS}</span>`;
const outCaption = (o) =>
  `<span class="gm-oc" data-dk-id="${esc(o.id)}" ${wide(o)}>${bigTag(o)}<u>${esc(o.first)}</u><b>${esc(o.last)}</b>${whyHtml(o)}${deltaHtml(o)}</span>`;

/** One seat's picture: the man out behind his replacement, the replacement in front. */
function stageHtml({ man: m, seat }, out, x) {
  const label = m ? labelOf(m) : null;
  return (
    `<div class="gm-stage${out ? ` has-out size${Math.min(out.size, 3)} age${ageOf(gameOut(out))}` : ""}"><span class="gm-seat">${seat}</span>${out ? outFigure(out, x) : ""}` +
    (m ? `<span class="gm-fg">${cut(m, x, "", true)}</span>` : `<span class="gm-none">No starter named</span>`) +
    `${out ? outCaption(out) : ""}${label ? `<span class="gm-bd ${label.cls}"${hoverOf(label)}>${esc(label.words)}</span>` : ""}` +
    `${m ? flipBtn(m, x, " gm-on-five") : ""}${out ? flipBtn(out, x, " gm-on-out") : ""}</div>`
  );
}

function starterColumn(s, outs, x, i, marks) {
  const m = s.man;
  return (
    `<div class="gm-col ${m ? stateCls(m) : "none"}" style="--i:${i}" ${m ? open(m) : ""}>${stageHtml(s, standsOut(outs), x)}` +
    `<div class="gm-nb">${m ? name(m) : ""}${m?.dk.includes(s.seat) ? "" : `<span class="gm-ps">${s.seat}</span>`}${m ? minutes(m) : ""}${m ? markLine(marks.get(m.id)) : ""}</div></div>`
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
    `<div class="gm-bn gm-ol age${ageOf(gameOut(m))} ${row}" style="--o:200" ${open(m)}><span class="gm-th">${cut(m, x)}${CROSS}</span><div class="gm-bt">` +
    `<span class="gm-nn" ${wide(m)}><u>${esc(m.first)}${beside ? ` ${why}` : ""}</u><span><b>${esc(m.last)}</b></span></span>${beside ? "" : why}</div>${deltaHtml(m)}${flipBtn(m, x)}</div>`
  );
};

/** The mark on the man who gains when a Questionable man sits (Adam 5:28 PM 12-18: on the gainer's own card, never on the sitter's): "Starts if Brown sits", "Starts at PG if Brown sits", "+7 if Kennard sits". mark: { sitter (his name as said), at } or { sitter, more }. */
const markWords = (k) =>
  k.more === undefined
    ? `Starts${k.at ? ` at ${k.at}` : ""} if ${k.sitter} sits${k.min ? ` (${k.min} min)` : ""}`
    : `+${k.more} if ${k.sitter} sits`;
// one span a mark, so a line breaks between two marks and never inside one that has room
const markLine = (list) =>
  list ? `<small class="gm-gain">${list.map((k) => `<span>${esc(markWords(k))}</span>`).join(" ")}</small>` : "";

// --o: his place in the rotation, most minutes first, where the bench is one grid (gm.css, an iPad)
const benchMan = (m, x, row, marks) =>
  `<div class="gm-bn ${stateCls(m)} ${row}" style="--o:${100 - (m.min ?? 0)}" ${open(m)}><span class="gm-th">${cut(m, x)}</span><div class="gm-bt">${name(m, labelOf(m))}</div>${minutes(m)}${markLine(marks.get(m.id))}${flipBtn(m, x)}</div>`;

/**
 * The marks of the team: Map man id -> [{ sitter, at } | { sitter, more }], one for each Questionable man whose sitting gains him a start or GAIN_MIN minutes, put on that man wherever he is shown: a starter's nameplate, a bench card or a quiet line.
 */
function marksOf(t, x) {
  const marks = new Map(),
    shown = new Map(
      [
        ...t.five.map((s) => s.man).filter(Boolean),
        ...SEATS.flatMap((seat) => [...t.bench[seat], ...t.rest[seat]]),
      ].map((m) => [m.say, m]),
    );
  for (const sitter of t.men.filter((m) => m.q)) {
    const words = x.gains(sitter);
    if (!words) continue;
    const { fills, rest } = splitGains(words),
      add = (who, mark) => {
        const m = shown.get(who);
        if (m) marks.set(m.id, [...(marks.get(m.id) ?? []), { sitter: sitter.say, ...mark }]);
      };
    for (const f of fills)
      add(f.name, { at: f.at, ...(f.more ? { min: (shown.get(f.name)?.min ?? 0) + f.more } : {}) }); // the minutes he would get then (Adam 5:39 PM 12-18)
    for (const piece of rest ? rest.split(", ") : []) {
      const hit = /^(.+) \+(\d+)$/.exec(piece);
      if (hit) add(hit[1], { more: Number(hit[2]) });
    }
  }
  return new Map([...marks].map(([id, list]) => [id, oneEach(list)]));
}
/** The same gain from several men is one mark: "+6 if Powell or Jones sits". Pure. */
function oneEach(list) {
  const by = new Map();
  for (const k of list) by.set(k.more ?? k, [...(by.get(k.more ?? k) ?? []), k]);
  return [...by.values()].map((l) => ({
    ...l[0],
    sitter: l
      .map((k) => k.sitter)
      .join(", ")
      .replace(/, ([^,]+)$/, " or $1"),
  }));
}

/** The men with no card at one position (Adam 5:28 and 5:33 PM 12-18): quiet lines under its last card, a man with a mark first, then the most minutes; no picture, his name opens his card. gone: the men out who are not named, their names run on under them, so that every man can be flipped. */
function restLines(list, gone, marks, x) {
  const one = (m) =>
    `<span class="gm-rm" ${open(m)}><b>${esc(m.name)}</b><i>${esc(chipOf(m))}</i><i>${esc(priceOf(m))}</i><strong>${m.min}<s>min</s>${deltaHtml(m)}</strong>${flipBtn(m, x)}` +
    `${marks.has(m.id) ? `<em>${esc(marks.get(m.id).map(markWords).join(", "))}</em>` : ""}</span>`;
  const off = (m) => `<span class="gm-gm" ${open(m)}><b>${esc(m.name)}</b>${deltaHtml(m)}${flipBtn(m, x)}</span>`;
  const first = [...list].sort((a, b) => Number(marks.has(b.id)) - Number(marks.has(a.id)));
  if (!first.length && !gone.length) return "";
  return `<span class="gm-rest">${first.map(one).join("")}${gone.length ? `<span class="gm-gone"><i>Out</i>${gone.map(off).join("")}</span>` : ""}</span>`;
}
/** The widths of the five positions, as the screen's share of each: a man out behind his replacement takes more, so both faces are seen, and so does a long name or mark, so it stays large. In the rem gm.css writes them at. */
const widthsOf = (t, marks) =>
  SEATS.map((seat, i) => {
    const five = t.five[i].man,
      up = standsOut(t.outs[seat]),
      needs = [
        up ? 24 : 18.5,
        five ? emOf(five.last) * 3.05 + chipOf(five).length * 0.69 + 1.2 : 0,
        ...t.outs[seat]
          .filter((m) => m !== up)
          .map((m) => emOf(m.first) * 1.1 + outWords(m).length * 0.56 + (gameOut(m) === 1 ? 10 : 7)),
        ...t.bench[seat].map((m) =>
          Math.max(
            emOf(m.last) * 1.75 + chipOf(m).length * 0.6 + 9.5,
            emOf(m.first) * 1.1 + (labelOf(m)?.words.length ?? 0) * 0.55 + 10.5,
            ...(marks.get(m.id) ?? []).map((k) => markWords(k).length * 0.69 + 0.5),
          ),
        ),
      ];
    return `minmax(0,${Math.min(Math.max(...needs), 27).toFixed(1)}fr)`;
  }).join(" ");

/**
 * One team, the whole scene. t: gm-model.js teamModel; opp: { code, home (this team is at home), tip } or null; x: { colourOf(team) -> { t1 }, head(man, big) -> address or null, gains(man) -> the line of who
 * gains if he sits, or null; flips: id -> "sits" | "plays" (flipBtn); whatif: what the flips are called, which then stands where the sentences do with the way back under it }. Pure.
 */
export function sceneHtml(t, opp, x) {
  const marks = marksOf(t, x),
    [first, second] = teamSentences(t),
    code = esc(t.code),
    toConsole = `data-card-console="${code}" title="Open the ${esc(nickname(t.code))} in the Console"`;
  // --i: the position's place in the team, by which a phone stacks each man with his own line and bench (gm.css)
  const cols = SEATS.map((seat, i) => starterColumn(t.five[i], t.outs[seat], x, i, marks)).join(""),
    // the men who play come first and the men out under them, however new; only a star or a key player out (bigTag) heads the column, however long he has been out (Adam 5:40 PM 12-18)
    under = SEATS.map((seat) => {
      const outs = t.outs[seat].filter((m) => m !== standsOut(t.outs[seat])),
        big = (m) => m.size <= 2;
      return [...outs.filter(big), ...t.bench[seat], ...outs.filter((m) => !big(m))];
    }),
    restOf = SEATS.map((seat) => restLines(t.rest[seat], t.gone[seat], marks, x)),
    // a row with a mark under one of its men is held by its top, so every face of the row stays on one line across the team
    top = (k) => (under.some((l) => l[k] && marks.has(l[k].id)) ? "top" : ""),
    lines = under.map((l) => l.map((m, k) => (m.out ? outLine(m, x, top(k)) : benchMan(m, x, top(k), marks)))),
    // the quiet lines of a position start in the row under its last card (straight under the starter with no card) and run down through the rows it has spare
    below = lines
      .map(
        (l, i) =>
          `<div class="gm-bc" style="--i:${i}">${l.join("")}${restOf[i] ? restOf[i].replace("<span ", `<span style="grid-row:${l.length + 1}/-1" `) : ""}</div>`,
      )
      .join("");
  // --rows: the tallest column of the bench, so a short bench is drawn larger and a long one leaves the five their room; --rr: the rows the columns share, one more where the tallest column has quiet lines under it;
  // --sl: the most quiet lines under one position, which the bench cards give up
  const rows = Math.max(1, ...lines.map((l) => l.length)),
    rr = rows + (lines.some((l, i) => restOf[i] && l.length === rows) ? 1 : 0),
    sl = Math.max(0, ...SEATS.map((seat) => t.rest[seat].length + Math.ceil(t.gone[seat].length / 2)));
  return (
    `<section class="gm-sc" style="--c:${esc(x.colourOf(t.code).t1)};--c2:${esc(x.colourOf(t.code).g2 ?? x.colourOf(t.code).t2 ?? x.colourOf(t.code).t1)};--rows:${rows};--rr:${rr};--sl:${sl};--cols:${widthsOf(t, marks)}"><span class="gm-abc" aria-hidden="true">${esc(t.code)}</span><span class="gm-wm" aria-hidden="true">${logo(t.code)}</span><header>` +
    `<button type="button" class="gm-tl" ${toConsole} tabindex="-1" aria-hidden="true">${logo(t.code)}</button>` +
    `<div class="gm-say"><button type="button" class="gm-tm" ${toConsole}><h2>${esc(nickname(t.code))}</h2>${t.rotation ? `<small class="gm-rot" title="Every man we expect to play tonight">${t.rotation}-man rotation</small>` : ""}${t.b2b ? restDot({ team: t.code, rest_b2b2nd: true }) : ""}</button>` +
    (x.whatif
      ? `<b>${esc(x.whatif)}</b><button type="button" class="gm-back" data-gm-tonight>Back to tonight</button></div>`
      : `${first ? `<b>${esc(first)}</b>` : ""}${second ? `<span>${esc(second)}</span>` : ""}</div>`) +
    (opp
      ? `<button type="button" class="gm-vs" data-gm-team="${esc(opp.code)}" title="Show the ${esc(nickname(opp.code))}"><span><small>${opp.home ? "vs" : "at"}</small><b>${esc(nickname(opp.code))}</b>${opp.tip ? `<em>${esc(opp.tip)}</em>` : ""}</span>${logo(opp.code)}</button>`
      : "") +
    `</header><div class="gm-five">${cols}</div><div class="gm-below">${below}</div></section>`
  );
}

/** The last line of the screen: what the marks mean (the blue dot only on a night one is in the row), and beside it what could not be read or counted of the team on show. It has its own room, so it covers nobody. marks: the picker's; whatif: the minutes marks are then the flips'. Pure. */
export const footHtml = (lines, marks, whatif = false) =>
  `<p class="gm-key"><span><i class="mk"></i>new out tonight</span>` +
  (Object.values(marks).includes("back") ? `<span><i class="mk bk"></i>back tonight</span>` : "") +
  `<span><i class="b2bdot b2b2"></i>second night in a row</span>` +
  (whatif
    ? `<span><i class="gm-d plus">+</i><i class="gm-d minus">−</i>minutes the what-if moves</span></p>`
    : `<span><i class="up">▲</i><i class="dn">▼</i>minutes against his usual</span></p>`) +
  (lines.length ? `<p class="gm-note">${lines.map(esc).join(" ")}</p>` : "");
