// The lineup row and the totals block (optimizer standard A5, A11, A19, A20): every result card and late swap mode draw their
// slots through cardRowHtml and their totals through capLine. The working lineup on the Player list passes `wk` and draws its
// own roster-card row (wkRowHtml: Salary, Proj, Value, Own under a header row) and its own totals layout, over the same capLine.
// A card row is the slot (boxed, first at the left, every path), the team logo, the name (it opens the player card), the injury letter, then Sal, Proj, Own.
// A missing figure is the board's dash with a reason, never zero (RULES R1). Pure: no DOM, tested in node.
import { esc, money, dec1, logo, statusBadge, restDot } from "./board-util.js?v=3fe2aa63f6dc";
import { SALARY_CAP } from "./slots.js?v=3fe2aa63f6dc";
import { outFor, OUT_WHY, UNKNOWN_WHY, valuePer1k } from "./figures.js?v=3fe2aa63f6dc";
/** A man's Value as the Player list shows it: his row's value, else projection per $1,000 (figures.js valuePer1k, the one copy). */
const valueOf = (p) => (typeof p.value === "number" ? p.value : valuePer1k(p.projection, p.salary));

/** A lineup's totals from the slate's current figures; each is null when any man (or his figure) is missing (RULES R1). */
export function totals(men) {
  const sum = (f) => (men.every((p) => p && typeof p[f] === "number") ? men.reduce((t, p) => t + p[f], 0) : null);
  return { salary: sum("salary"), projection: sum("projection"), floor: sum("floor"), own: sum("proj_own") };
}

/** A Cash lineup's floor for its foot: the figure, or the dash with why. on: the number the lineup was built on (or would be now), which lights the floor when it is that one. `quiet`: the working
 *  lineup's own small line under its projection. Pure. */
export function floorHtml(floor, { on = null, why = "", dash, quiet = false }) {
  const text = floor == null ? dash(why) : dec1(floor),
    title = `What these men give at the minutes each falls to on his worst 1 night in 4${on ? `. Built on ${on}s` : ""}`,
    cls = `fl${on === "floor" ? " on" : ""}`;
  return quiet
    ? `<em class="of ${cls}" title="${title}">Floor ${text}</em>`
    : `<span class="${cls}" title="${title}">Floor <b>${text}</b></span>`;
}

/** A lineup's value: its projection per $1,000 of its salary (the table's Val form); null with no men, a man's figure missing, or no salary. Pure. */
export function totalValue(men) {
  if (!men.length) return null;
  const t = totals(men);
  return t.salary > 0 && t.projection != null ? t.projection / (t.salary / 1000) : null;
}

/** Whether a man's own row has him Out (his own In or Out call first, figures.js outFor). Pure. */
export const isOutNow = (p) => outFor(p, { engine: true });
/** The red OUT tag after an Out man's name on a lineup row (Adam 8:01 PM 12-02); a span, as the Lineups tab's cards hide a row's <i> and <small>. */
export const OUT_TAG = `<span class="otag" title="Out now: our feeds, the news or your own mark">OUT</span>`;

/**
 * What has become of a man on a frozen lineup card, from the board now; null when nothing has. p: his row as the card holds it; live: dk_id to the row on the board;
 * outNames: a Set of the names on the slate's Out list. The card's figures stay frozen; only this reads live. Pure.
 */
export function lineupTag(p, live, outNames) {
  if (!p) return null;
  if (p.stale && !p.name) return null;
  const row = live.get(p.dk_id);
  if (!row) return p.out === true || outNames?.has(p.name) ? "Out" : "off the slate"; // p.out: a stub the slate's out list names (lineups-tab.js prep)
  return outFor(row, { engine: true }) ? "Out" : null;
}

/** The frozen men of one lineup a DK file cannot write, having no row on the slate, as a sentence's words; [] with none. A man who is Out is written like any other (Adam 2:59 PM 12-24). Pure. */
export function lineupRefusals(men, live) {
  return men
    .filter((p) => p && !(p.stale && !p.name) && !live.has(p.dk_id))
    .map((p) => `${p.name} is no longer on this slate`);
}

/** A player's name as the button that opens his card (board.js reads data-dk-id from any click). `cls` adds a class. */
export const nameLink = (p, cls = "", short = "", text = null, fit = false) =>
  `<button class="pn${cls ? ` ${cls}` : ""}" data-dk-id="${esc(p.dk_id)}"${short ? ` data-short="${esc(short)}"` : ""}${fit ? ` data-fit="${esc(p.name)}"` : ""}title="Open ${esc(p.name)}'s card">${esc(text ?? p.name)}</button>`;

/** A Lineups card's name: the same rule on every card, by the name's length and never by the room a row happens to have (the room varied with the dots and the stack mark, so one
 *  card showed "Giannis Antet…" and the next "G. Antetokoun…"): a name over CARD_NAME_MAX letters shows its first name as an initial, the others whole (walk-through 12-14, item 3). */
export const CARD_NAME_MAX = 17; // whole names up to Victor Wembanyama's fit beside the dots and the game at every width (measured 12-16); it was 9
export const cardName = (name) => (String(name ?? "").length > CARD_NAME_MAX ? shortName(name) : String(name ?? ""));

/** The name with the first name cut to an initial ("Onyeka Okongwu" -> "O. Okongwu"); a one-word name stays. A lineup card shows it
 *  only on a row where the whole name does not fit, so the last name and the chips always show. */
export const shortName = (name) => {
  const t = String(name ?? "")
    .trim()
    .split(/\s+/);
  return t.length > 1 ? `${t[0][0]}. ${t.slice(1).join(" ")}` : t.join(" ");
};

/** A note's list of men as card links; a man with no dk_id or no name stays plain text. */
export const nameLinks = (men) =>
  men.map((p) => (p.dk_id != null && p.name ? nameLink(p, "il") : esc(p.name ?? p.dk_id))).join(", ");

/** The "N men skipped" button's few words of why, counted by the optimizer's reasons (figures.js OUT_WHY and UNKNOWN_WHY); every other reason (a missing figure, no DraftKings id) is
 *  "other (see list)", the list it opens naming each: "25 men skipped: 23 Out, 2 other (see list)". Pure. */
export function skippedWords(skipped) {
  const n = skipped.length,
    by = { out: 0, unknown: 0, other: 0 };
  for (const s of skipped) by[s?.why === OUT_WHY ? "out" : s?.why === UNKNOWN_WHY ? "unknown" : "other"]++;
  const parts = [
    [by.out, "Out"],
    [by.unknown, "playing unknown"],
    [by.other, "other (see list)"],
  ]
    .filter(([k]) => k)
    .map(([k, w]) => `${k} ${w}`);
  return `${n} ${n === 1 ? "man" : "men"} skipped: ${parts.join(", ")}`;
}

/** The list a "men skipped" note opens; a man with a dk_id is a card link. */
export function skippedList(skipped) {
  return `<ul class="skl">${skipped
    .map((s) => {
      const t = `${s.name ?? "No name"} (${s.why})`;
      return `<li title="${esc(t)}">${s.dk_id != null && s.name ? `${nameLinks([s])} (${esc(s.why)})` : esc(t)}</li>`;
    })
    .join("")}</ul>`;
}

const teamAttr = (team, colourOf) => {
  if (!colourOf) return "";
  const c = colourOf(team);
  return ` style="--t1:${esc(c.t1)};--t2:${esc(c.t2)}"`;
};
const fig = (cls, label, html) => `<span class="${cls}"><i>${label}</i>${html}</span>`;

/** The working lineup's name button: the whole name; a name over 20 letters also carries its initial form (board.css shows that one
 *  on the narrow panel, so the last name stays whole whatever the font). Fixed by length, not measured: no first-draw font race. */
function wkName(p) {
  const long = String(p.name ?? "").length > 20;
  return `<button class="pn" data-dk-id="${esc(p.dk_id)}" title="Open ${esc(p.name)}'s card">${long ? `<span class="nf">${esc(p.name)}</span><span class="ns">${esc(shortName(p.name))}</span>` : esc(p.name)}</button>`;
}

/**
 * The working lineup's row (Player list, `wk`): slot badge, logo, name with position over "TEAM vs OPP · tip", then Salary, Proj,
 * Value, Own in columns the header row above the slots names, the control cell last. An open seat is the slot and "Empty" only.
 * Same params as cardRowHtml; `when(tip)` writes the tip time. A missing figure is the dash with its reason (RULES R1).
 */
function wkRowHtml({ slot, p, dash, colourOf, cls, attrs, ctl, note, emptyLabel, when, mark = null }) {
  const row = (extra, style, body) =>
    `<div class="crow wkr${cls ? ` ${cls}` : ""}${extra}"${attrs}${style}><span class="sl">${esc(slot)}</span>${body}</div>`;
  if (p === undefined) return row(" empty", "", `<div class="sn"><b>${esc(emptyLabel)}</b></div>`);
  const ctlCell = ctl == null || ctl === "" ? "<span></span>" : ctl;
  const f = (c, v, why) => `<span class="${c}">${v == null ? dash(why) : v}</span>`;
  if (p === null || p.stale) {
    const id = p?.dk_id == null ? "" : `<small>DraftKings id ${esc(p.dk_id)}</small>`;
    const gone = "this player is no longer on this slate";
    return row(
      " stale",
      "",
      `<span></span><div class="sn"><b>${p?.name ? `${esc(p.name)} · ${esc(note || "off the slate")}` : "Not on this slate"}</b>${id}</div>${f("ss", null, gone)}${f("sp", null, gone)}${f("sv", null, gone)}${f("so", null, gone)}${ctlCell}`,
    );
  }
  const matchup = p.oppText ? esc(p.oppText) : dash("no opponent in this slate file");
  const t = p.tip ? (when ? when(p.tip) : p.tip) : null;
  const tip = t
    ? esc(t).replace(/ [AP]M ET$/, '<span class="tz">$&</span>') // a short seat hides it, so the time itself is never cut (optimizer-panel.css)
    : dash("no tip time in this slate file");
  const out = isOutNow(p); // the working lineup holds his live row: Out now is read off it (Adam 8:01 PM 12-02)
  return row(
    `${colourOf ? " tm" : ""}${out ? " isout" : ""}`,
    teamAttr(p.team, colourOf),
    `${logo(p.team, "sm")}<div class="sn"><div class="sn1">${wkName(p)}${out ? OUT_TAG : ""}${restDot(p)}${p.positions?.length ? `<span class="pos">${esc(p.positions.join("/"))}</span>` : ""}<span class="inj1">${statusBadge(p, mark?.inj, mark?.settled)}</span></div><small><span class="inj2">${statusBadge(p)}</span>${esc(p.team)} ${matchup} · ${tip}${note ? ` · ${esc(note)}` : ""}</small></div>` +
      f("ss", p.salary == null ? null : money(p.salary), "no salary in this slate file") +
      f("sp", p.projection == null ? null : p.projection.toFixed(1), "no projection in this pull") +
      f("sv", p.value == null ? null : p.value.toFixed(2), "no value in this pull") +
      f("so", p.proj_own == null ? null : p.proj_own.toFixed(1) + "%", "no projected ownership in this pull") +
      ctlCell,
  );
}

/**
 * The Lineups tab's game stamp on a card row (Adam 11-18, form 7:07 PM): the man's opponent ("@CLE" when his team is away, "vs CLE"
 * when home, derived from the game "MEM@CLE": the team before the @ is away) and his tip time from when(tip) ("7:00pm"). A game that
 * has started (`started`, a Set of dk_ids) shows its time dimmed. A missing game, tip or a team not in its game is the board's dash
 * with its reason (RULES R1). Pure.
 */
export function gameStampHtml(p, { when = null, started = null, dash }) {
  const [away, home] = String(p.game ?? "").split("@");
  const opp = !p.game ? null : p.team === away && home ? home : p.team === home && away ? away : null; // just the team (Adam 3:24 PM 12-10)
  const matchup = !p.game ? dash("no game in this slate file") : opp ? esc(opp) : dash("his team is not in this game");
  const t = p.tip ? (when ? when(p.tip) : p.tip) : null;
  const time = t
    ? `<span class="gtm${started?.has(p.dk_id) ? " gst" : ""}">${esc(String(t).replace(/pm$/, ""))}</span>` // no game tips in the morning, and the "pm" only took the name's room (Adam 7:26 PM 12-15)
    : dash("no tip time in this slate file");
  const at = opp ? `<i class="gat">${p.team === away ? "@" : "vs"} </i>` : ""; // shown on the phone and iPad only (lineups.css hides a row's <i>)
  return `<span class="gmx" title="${esc(p.game ?? "")}">${at}${matchup} ${time}</span>`;
}

/**
 * One row. p: a slate player, undefined (an open slot) or null / { dk_id, stale } (no longer on the slate). `ctl` is the
 * control cell's markup ("" for an empty one); null draws no control column (the result cards). `cls` and `attrs` add the
 * caller's classes and attributes; `note` follows the matchup on the second line. colourOf(team) gives the team treatment.
 * `emptyLabel` is what an open slot reads (`Empty` unless the lineup's own state is not known yet). `stamp` is the game stamp
 * (gameStampHtml) a lead-logo row carries after its name; "" draws none. `out`: the man is Out now by the board's own truth (Adam 8:01 PM 12-02): his name in red and the OUT tag.
 */
export function cardRowHtml({
  slot,
  p,
  dash,
  colourOf = null,
  cls = "",
  attrs = "",
  ctl = null,
  note = "",
  emptyLabel = "Empty",
  lead = "slot",
  corr = null,
  wk = false,
  when = null,
  stamp = "",
  out = false,
  dot = "",
  mark = null, // his board mark (board-marks.js of): its news ruling gives a man Questionable in the news alone his Q here too (Adam 11:49 AM 01-01)
  noteOnly = false, // the second line holds the note alone (Late Optimize's slots: beside the matchup its words were cut; the row's title has the matchup)
  fit = false, // his whole name where the row has room, else "V. Wembanyama" (fit-names.js, run over the drawn panel)
}) {
  if (wk) return wkRowHtml({ slot, p, dash, colourOf, cls, attrs, ctl, note, emptyLabel, when, mark });
  if (out && p && !p.stale) cls = `${cls}${cls ? " " : ""}isout`;
  // lead "logo" (the Lineups tab's cards): the same boxed slot first, then the logo; the compact grid and hidden position/matchup are lineups.css.
  const logoLead = lead === "logo";
  const row = (extra, style, body) =>
    `<div class="crow${logoLead ? " lead" : ""}${ctl == null ? " noctl" : ""}${cls ? ` ${cls}` : ""}${extra}"${attrs}${style}><span class="sl">${esc(slot)}</span>${body}</div>`;
  const chip = corr
    ? `<span class="corr" style="--cc:${esc(corr.colour)}" title="Game stack: men from both sides of this game are in the lineup (same dot colour = same game)" aria-label="game stack"></span>`
    : ""; // a dot, not the CORR word, so the name keeps its room (Adam 10:34 AM 12-14)
  if (p === undefined) return row(" empty", "", `<span></span><div class="sn"><b>${esc(emptyLabel)}</b></div>`);
  const ctlCell = ctl == null ? "" : ctl === "" ? "<span></span>" : ctl;
  if (p === null || p.stale) {
    const gone = dash("this player is no longer on this slate");
    const id = p?.dk_id == null ? "" : `<small>DraftKings id ${esc(p.dk_id)}</small>`;
    return row(
      " stale",
      "",
      `<span></span><div class="sn"><b>${p?.name ? `${esc(p.name)} · ${esc(note || "off the slate")}` : "Not on this slate"}</b>${id}</div>${ctlCell}${fig("ss", "Sal", gone)}${fig("sp", "Proj", gone)}${logoLead ? fig("sv", "Val", gone) : ""}${fig("so", "Comb%", gone)}`,
    );
  }
  const matchup = p.oppText ? esc(p.oppText) : dash("no opponent in this slate file");
  // A row that carries the OUT tag skips his status badge: a man Out on the board would otherwise read "OUT OUT" (saved cards, 12-23).
  return row(
    colourOf ? " tm" : "",
    teamAttr(p.team, colourOf),
    `${logo(p.team, "sm")}<div class="sn"><div class="sn1">${logoLead ? nameLink(p, "", shortName(p.name), cardName(p.name)) : nameLink(p, "", shortName(p.name), null, fit)}${out ? OUT_TAG : ""}${dot}${restDot(p)}${p.positions?.length ? `<span class="pos">${esc(p.positions.join("/"))}</span>` : ""}${out ? "" : logoLead ? statusBadge(p, mark?.inj, mark?.settled).replace(/>Q\/[QPD] /, ">Q ") : statusBadge(p, mark?.inj, mark?.settled)}${chip}${stamp}</div><small>${noteOnly ? esc(note) : `${esc(p.team)} ${matchup}${note ? ` · ${esc(note)}` : ""}`}</small></div>${ctlCell}` +
      fig("ss", "Sal", p.salary == null ? dash("no salary in this slate file") : money(p.salary)) +
      fig("sp", "Proj", p.projection == null ? dash("no projection in this pull") : p.projection.toFixed(1)) +
      (logoLead ? fig("sv", "Val", valueOf(p) == null ? dash("no value in this pull") : valueOf(p).toFixed(2)) : "") + // the Lineups card's Value (Adam 2:13 PM 12-04): shown on the phone and iPad only (phone.css), same figure and form as the Player list's Val
      fig(
        "so",
        "Comb%",
        p.proj_own == null ? dash("no projected ownership in this pull") : p.proj_own.toFixed(1) + "%",
      ),
  );
}

/** The working lineup's totals on one line (design idea B10): salary left, projection and ownership, each with its small figures under it. figs: [label, number, small html]. Pure. */
const workCap = (pct, over, figs) =>
  `<div class="cap"><div class="capbar${over ? " over" : ""}"><i style="width:${pct}%"></i></div><div class="wkt">${figs.map(([label, num, small = ""], i) => `<div${over && i === 0 ? ' class="overcap"' : ""}><span>${label} </span><b>${num}</b>${small}</div>`).join(" ")}</div></div>`;

/**
 * The cap bar and the lineup's totals, drawn under the last slot from the first man on (A11): Salary used, Salary left, Proj,
 * Own. With nobody in yet the two scores are dashes, never zero. Over the cap, Salary left is a red negative.
 * `unknown`: the lineup itself has not been read, so nothing here can be known: all four are dashes and the bar is empty.
 * `perOpen` and `valueTot` (a number or null) are the working lineup's, whose totals are workCap's; absent for the cards.
 * `cash`: a Cash lineup, whose floor stands beside its projection (floorHtml); a GPP one says nothing of floors. `builtOn`: the number it was built on, or null.
 */
export function capLine(
  men,
  { dash, unknown = false, short = false, perOpen = null, valueTot, cash = false, builtOn = null },
) {
  if (unknown) {
    const d = dash("the working lineup has not loaded");
    if (valueTot !== undefined)
      return workCap(0, false, [
        ["Salary left", d],
        ["Proj", d],
        ["Comb%", d],
      ]);
    return `<div class="cap"><div class="capbar"><i style="width:0%"></i></div><div class="capt">${["Salary used", "Salary left", "Proj", "Comb%"].map((l) => `<span>${l} <b>${d}</b></span>`).join("")}</div></div>`;
  }
  const t = totals(men);
  const known = t.salary != null;
  const used = known ? t.salary : 0;
  const over = known && used > SALARY_CAP;
  const pct = Math.min(100, (used / SALARY_CAP) * 100);
  const why = men.length
    ? "a man in this lineup has no figure here or is no longer on this slate"
    : "no man in this lineup yet";
  const score = (v, f) => (v == null || !men.length ? dash(why) : f(v));
  const work = valueTot !== undefined,
    floor = cash ? floorHtml(men.length ? t.floor : null, { on: builtOn, why, dash, quiet: work }) : "";
  if (work)
    return workCap(pct, over, [
      [
        "Salary left",
        over ? `−${money(used - SALARY_CAP)}` : known ? money(SALARY_CAP - used) : dash(why),
        perOpen == null ? "" : `<em title="Salary left divided by the open slots">Per open slot ${money(perOpen)}</em>`,
      ],
      [
        "Proj",
        score(t.projection, dec1),
        `${floor}<em title="Projection per $1,000 of salary used">Value ${score(valueTot, (v) => v.toFixed(2))}</em>`,
      ],
      ["Comb%", score(t.own, (v) => v.toFixed(1) + "%")],
    ]);
  // `short` (the Lineups tab's cards): "Salary $50,000  Left $0  Proj 285.5  Floor 259.4  Own 172.6%", all on one line.
  const parts = [
    short
      ? `<span>Salary <b>${known ? money(t.salary) : dash(why)}</b></span>`
      : `<span>Salary used <b>${known ? money(t.salary) : dash(why)}</b><i class="ofcap"> / ${money(SALARY_CAP)}</i></span>`,
    over
      ? `<span class="overcap">${short ? "Left" : "Salary left"} <b>−${money(used - SALARY_CAP)}</b></span>`
      : `<span>${short ? "Left" : "Salary left"} <b>${known ? money(SALARY_CAP - used) : dash(why)}</b></span>`,
    `<span>Proj <b>${score(t.projection, dec1)}</b></span>`,
    ...(floor ? [floor] : []),
    `<span class="cown">Comb% <b>${score(t.own, (v) => v.toFixed(1) + "%")}</b></span>`, // cown: a Lineups card with no ownership for any man leaves it off (lineups.css .noown)
  ];
  return `<div class="cap"><div class="capbar${over ? " over" : ""}"><i style="width:${pct}%"></i></div><div class="capt">${parts.join("")}</div></div>`;
}
