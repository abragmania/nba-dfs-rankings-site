// The Constellation tab's markup (Adam 2:50 PM 12-11, direction D; reworked 3:15 PM: the constellation is always the screen, a star's options fan out around it as planets): pure strings, drawn by constellation.js
// into nodes it keeps (so a planet that stops fitting fades to grey instead of being replaced). Each builder gives a node's STATIC inner html; `.rs` holds the reasons a man does not fit ("over by $X", "no spot
// left for a C": constellation-math.js fitFor), the node's state classes the rest. Figures come from constellation-rows.js; the face is cash-cards.js's own; the S / B mark is board-marks.js's; the minutes-limit
// chip and injury badge are board-util.js's; the per-stat opponent chips are opp-view.js's, shaded as on the player card (green a defense to target, red a tough one). A name or a face opens the player card
// (data-dk-id: board.js's one handler); the + button locks him (data-cvlock).
import { esc, money, questionBadge, mrChip, logo, nameOpen, wholeText } from "./board-util.js?v=6b33e77a20ac";
import { oddsLabel, oddsLine, oddsHover } from "./q-odds.js?v=6b33e77a20ac";
import { faceHtml } from "./cash-cards.js?v=6b33e77a20ac";
import { LOCK_WORDS } from "./cash-rank.js?v=6b33e77a20ac";
import { starterChipHtml, tonightChip } from "./board-marks.js?v=6b33e77a20ac";
import { oppChipsHtml } from "./opp-view.js?v=6b33e77a20ac";
import { SLOTS } from "./slots.js?v=6b33e77a20ac";
import { colOf, TIER_NAMES } from "./constellation-math.js?v=6b33e77a20ac";

export const K = (n) => `$${(n / 1000).toFixed(1)}K`;
/** Money left: whole dollars under a thousand ("$100", not "$0.1K"), else K's form. Pure. */
export const leftText = (n) => (Math.abs(n) < 1000 ? `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n))}` : K(n));
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : "—");
const posText = (p) => (p.positions ?? []).join("/");
const dash = (t) => `<span class="cv-dash" title="${esc(t)}">—</span>`;
export const shortName = (n) => String(n ?? "").replace(/^(\S)\S*\s+/, "$1. ");
/** His last name for a planet's label ("Holland II", "Antetokounmpo"): the whole of it, never cut. */
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
export const lastName = (n) => {
  const rest = String(n ?? "")
    .trim()
    .split(/\s+/)
    .slice(1);
  while (rest.length > 1 && SUFFIX.test(rest.at(-1))) rest.pop();
  return rest.join(" ") || String(n ?? "");
}; // "Holland II" -> "Holland", "Carter Jr." -> "Carter" (visual QA 12-11, item 9)
/** His whole name on two lines, first over the rest: one form of name across the screen, as the rail writes it (R72), in no more width than his surname took. */
const twoLines = (n) =>
  String(n ?? "")
    .trim()
    .replace(/\s+/, "\n");
const initials = (n) =>
  String(n ?? "?")
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** The reasons a man does not fit, both when both apply: "no spot left for a C" and "over by $1,400". "" when he fits. */
export const reasonsHtml = (fit) =>
  !fit || (fit.ok && !fit.noSpot)
    ? ""
    : `${fit.noSpot ? `<span class="cv-why ns">${esc(fit.noSpot)}</span>` : ""}${fit.over > 0 ? `<span class="cv-why ov">over by ${money(Math.round(fit.over))}</span>` : ""}`;

const pill = (r) => starterChipHtml(r.chip ?? tonightChip(r.p));
/** The chips a cash lineup is judged on, prominent: S / B (confirmed green, expected orange), a minutes limit (MR), the injury badge (Questionable). */
export const certainHtml = (r) => `${pill(r)}${r.q || r.inj ? questionBadge(r.p, r.inj, r) : mrChip(r.mr)}`; // the badge carries the minutes-limit chip itself
const scoreText = (r) => (r.v.cash === null ? "—" : `${Math.round(r.v.cash)}%`);
const lockMark = (r) => (r.lock ? `<span class="cv-lk" title="${esc(LOCK_WORDS)}">LOCK</span>` : "");
const faceOpen = (r, src) =>
  `<span class="cv-fo" data-dk-id="${esc(r.id)}" role="button" tabindex="0" title="Open ${esc(r.p.name)}'s card">${faceHtml(r.p, src)}</span>`;

/** The opponent: his logo and abbreviation, and where. */
export const oppHtml = (r) =>
  r.p.opponent ? `<span class="cv-opp">${logo(r.p.opponent)}<b>${esc(r.p.opponent)}</b></span>` : "";
/** The overall defense meter, red (strong, tough) to green (weak, a defense to target), with its marker and words; pace as an arrow. */
export function meterHtml(r) {
  const d = r.def;
  if (!d)
    return `<span class="cv-meter none" title="no DK/min build of ours for him: no opponent reading">no defense reading</span>`;
  const pa =
    d.pace === null
      ? ""
      : `<span class="cv-pace ${d.pace > 0 ? "up" : d.pace < 0 ? "dn" : ""}" title="Pace's effect on his DK/min: ${d.pace > 0 ? "+" : ""}${(d.pace / 10).toFixed(1)}%">${d.pace > 0 ? "▲" : d.pace < 0 ? "▼" : "▬"} pace</span>`;
  return `<span class="cv-meter"><span class="bar" title="${esc(`Opponent defense on his DK/min (our build): ${d.text}. Green: a defense to target. Red: a tough one.`)}"><i style="left:${d.pos}%"></i></span><b class="${d.cls}">${esc(d.text)}</b></span>${pa}`;
}
const lineHtml = (r) =>
  `${r.time ? `${esc(r.time)} · ` : ""}O/U <b>${r.line.total === null ? "—" : r.line.total}</b>${r.line.text ? ` · <b>${esc(r.line.text)}</b>` : ""}`;
const tagHtml = (r) =>
  r.tag
    ? `<div class="cv-tg" title="A MAJOR or KEY teammate is out (console-impact.js tiers)">⚡ ${esc(r.tag.text)}</div>`
    : "";

/**
 * A planet (a fanned option or a Top play): the circle (his headshot, his projection), the + that locks him, and under it his name, salary and minutes. d: its size (rem, by cash score).
 * `.rs` holds why he is greyed. A name and a face open his player card.
 */
export const planetInner = (r, src, d, tier = 0) =>
  `<div class="cv-drift" style="--d:${d.toFixed(2)}rem">${tier === 1 ? `<i class="cv-tier c">CORE</i>` : tier === 2 ? `<i class="cv-tier s">STRONG</i>` : ""}<div class="cv-pc"><span class="cv-pf">${faceOpen(r, src)}</span><b class="cv-pj">${f1(r.v.proj)}</b>${r.tag ? `<i class="cv-bolt" title="${esc(r.tag.text)}">⚡</i>` : ""}${r.q ? `<i class="cv-q${r.question ? ` ${oddsLabel(r.question.odds).lean}` : ""}" title="${esc(oddsHover(r.question?.odds) || r.q)}">${r.question ? esc(oddsLabel(r.question.odds).text) : "Q"}</i>` : ""}</div>` +
  `<button class="cv-plus" data-cvlock="${esc(r.id)}" title="Lock ${esc(r.p.name)} in" aria-label="Lock ${esc(r.p.name)} in">+</button>` +
  `<div class="cv-lab"><div class="cv-ln">${logo(r.p.team)}${nameOpen(twoLines(r.p.name), r.id, "b")}</div><span>${K(r.p.salary)} · ${esc(r.p.oppText ?? "")}</span><span class="rs"></span>${r.q ? `<button class="cv-sit" data-wiout="${esc(r.id)}" title="What if ${esc(r.p.name)} sits: his teammates' minutes and projections move (the temporary what-if layer, never saved)">if sits</button>` : ""}</div></div>`;
/** A small preview planet on an unfocused star: his face, projection, name and salary; a click opens the star. */
export const previewInner = (r, i, src) =>
  `<div class="cv-drift"><div class="cv-pc"><span class="cv-n">${i + 1}</span><span class="cv-pa">${faceHtml(r.p, src)}</span><b>${f1(r.v.proj)}</b><i>PROJ</i></div><div class="cv-lab"><b>${esc(twoLines(r.p.name))}</b><span>${K(r.p.salary)} · ${wholeText(r.v.min) ?? "—"}m</span></div></div>`;

/** The team strip (Adam 3:14 PM 12-11): who is out or hurt with his impact tier and games missed, who is back from a long absence and on which game of the ramp, the projected five. Circles, not a list. */
export function teamStripHtml(team, s, src) {
  if (s.noData)
    return `<div class="ts"><div class="tsh">${logo(team)} <b>${esc(team)}</b> tonight <small>no Console inputs for this team yet</small></div></div>`;
  const what = { Out: "OUT", "If out": "IF OUT", "If in": "IF IN", Doubtful: "D" };
  const playButton = (m) =>
    m.play
      ? `<button class="cv-sit" data-wiin="${esc(m.play.id)}" title="${esc(m.play.on ? `Take ${m.name} back Out: the real board` : `What if ${m.name} plays: his team's minutes and projections move. Temporary, never saved`)}">${m.play.on ? "Clear" : "If he plays"}</button>`
      : "";
  const hurt = s.big
    .map(
      (m) =>
        `<span class="tsm t${m.tier} ${m.status === "Out" ? "out" : m.status.startsWith("If ") ? "sit" : "qd"}" title="${esc(`${m.name}: ${m.status}, ${m.word}${m.missed !== null ? `, ${m.missed} games missed` : ""}`)}"><i>${esc(initials(m.name))}</i><small>${esc(m.name.split(" ").slice(-1)[0])}</small><em>${what[m.status] ?? "Q"} · ${esc(m.word)}</em>${m.missed !== null ? `<em class="g">${m.missed} g missed</em>` : ""}${playButton(m)}</span>`,
    )
    .join("");
  const back = s.back
    .map(
      (b) =>
        `<span class="tsm back" title="${esc(`${b.row.p.name}: back from ${b.missed} games out, game ${b.k} of the return ramp`)}">${faceHtml(b.row.p, src(b.row))}<small>${esc(b.row.p.name.split(" ").slice(-1)[0])}</small><em>BACK · game ${b.k}</em></span>`,
    )
    .join("");
  const five = s.five
    .map(
      (f) =>
        `<span class="tsf ${f.state}" title="${esc(`${f.row.p.name}: ${f.state === "confirmed" ? "confirmed" : "expected"} starter`)}">${faceHtml(f.row.p, src(f.row))}<u></u></span>`,
    )
    .join("");
  return `<div class="ts"><div class="tsh">${logo(team)} <b>${esc(team)}</b> tonight</div><div class="tsr">${hurt || `<small class="tsn">no MAJOR or KEY man out</small>`}${s.minor ? `<small class="tsmin" title="Out or hurt, tier MINOR or lower">+${s.minor} minor</small>` : ""}</div>${back ? `<div class="tsr">${back}</div>` : ""}<div class="tsr"><span class="tsl">Five</span>${five || `<small class="tsn">no five yet</small>`}<small class="tsn">${s.five.every((f) => f.state === "confirmed") && s.five.length ? "confirmed" : "expected"}</small></div></div>`;
}

/** The floating detail card beside a hovered planet: matchup, the defense meter and per-stat chips, pace, minutes, role, cash score, and his team's strip. */
export const detailHtml = (r, src, strip) =>
  `<div class="dh">${faceHtml(r.p, src(r))}<div class="dn"><b>${esc(r.p.name)}</b><small>${esc(r.p.team)} ${esc(posText(r.p))} · ${K(r.p.salary)}</small></div><div class="dp"><b>${f1(r.v.proj)}</b><small>proj</small></div></div>` +
  `<div class="dg"><span>${esc(String(r.p.oppText ?? "").split(" ")[0])}</span>${oppHtml(r)} · ${lineHtml(r)}</div><div class="dm">${meterHtml(r)}</div>${oppChipsHtml(r.p)}` +
  `<div class="dr"><span><b>${wholeText(r.v.min) ?? "—"}</b> min</span><span><b>${f1(r.v.val)}</b> value</span><span title="The share of tonight's near-optimal Cash lineups he is in, built on floors">cash <b>${scoreText(r)}</b></span><span class="dim" title="Projected ownership, Comb%: shown only (R29)">${r.v.own === null ? "—" : `${Math.round(r.v.own)}%`} own</span>${lockMark(r)}</div>` +
  `<div class="dc">${certainHtml(r)}${r.q ? `<button class="cv-sit big" data-wiout="${esc(r.id)}" title="Lay the existing If out what-if on him: his teammates' minutes, DK/min and projections re-run; temporary, never saved">If he sits</button>` : ""}</div>${r.question?.odds ? `<div class="cv-odds">${esc(oddsLine(r.question.odds))}</div>` : ""}${tagHtml(r)}${strip}`;

/** The list's cell for one column. */
function cell(key, r, src) {
  switch (key) {
    case "name":
      return `<td class="c-name"><button class="cv-plus sm" data-cvlock="${esc(r.id)}" title="Lock ${esc(r.p.name)} in" aria-label="Lock ${esc(r.p.name)} in">+</button><span class="cv-tf sm">${faceOpen(r, src)}</span>${logo(r.p.team)}${nameOpen(r.p.name, r.id, "span", "nm")}<small>${esc(posText(r.p))}</small>${lockMark(r)}<span class="rs"></span></td>`;
    case "tier":
      return `<td><span class="cv-tp t${r.tier ?? 3}">${TIER_NAMES[r.tier ?? 3]}</span></td>`;
    case "sal":
      return `<td class="n a">${K(r.p.salary)}</td>`;
    case "proj":
      return `<td class="n b">${f1(r.v.proj)}</td>`;
    case "val":
      return `<td class="n">${f1(r.v.val)}</td>`;
    case "min":
      return `<td class="n">${wholeText(r.v.min) ?? "—"}</td>`;
    case "cash":
      return `<td class="n">${scoreText(r)}</td>`;
    case "own":
      return `<td class="n dim">${r.v.own === null ? dash("no projected ownership") : `${Math.round(r.v.own)}%`}</td>`;
    case "total":
      return `<td class="n">${r.line.total === null ? dash("no game total") : r.line.total}</td>`;
    case "role":
      return `<td>${certainHtml(r)}</td>`;
    case "game":
      return `<td class="g">${esc(String(r.p.oppText ?? "").split(" ")[0])} ${oppHtml(r)}</td>`;
    case "def":
      return `<td class="df">${meterHtml(r)}</td>`;
    case "tag":
      return `<td class="tg">${r.tag ? `⚡ ${esc(r.tag.text)}` : ""}</td>`;
    default:
      return "<td></td>";
  }
}
export const rowInner = (r, keys, src) => keys.map((k) => cell(k, r, src).replace("<td", `<td data-c="${k}"`)).join("");
export const headHtml = (keys, sort) =>
  `<tr>${keys
    .map((k) => {
      const c = colOf(k);
      const on = c?.sort && sort.key === c.sort;
      return `<th class="${c?.sort ? "s" : ""}${on ? " on" : ""}" ${c?.sort ? `data-cvsort="${c.sort}"` : ""}>${esc(c?.label ?? k)}${on ? `<i>${sort.dir === "asc" ? "▲" : "▼"}</i>` : ""}</th>`;
    })
    .join("")}</tr>`;
export const colPickerHtml = (st, colsList) =>
  `<ul class="cv-collist">${colsList.map((c, i) => `<li class="colrow"><label><input type="checkbox" data-cvtick="${c.key}"${st.hidden.includes(c.key) ? "" : " checked"}${c.required ? " disabled" : ""}> ${esc(c.label)}</label><span><button data-cvstep="${c.key}" data-d="-1"${i === 0 ? " disabled" : ""} aria-label="Move ${esc(c.label)} up">▲</button><button data-cvstep="${c.key}" data-d="1"${i === colsList.length - 1 ? " disabled" : ""} aria-label="Move ${esc(c.label)} down">▼</button></span></li>`).join("")}</ul><button class="cv-reset" data-cvcolreset>Reset columns</button>`;

/** One star's inside: its slot, then his face, name, salary and projection when locked, else how many men can fill it. */
export function starInner(slot, r, nMen, ghost, src) {
  if (r) {
    const most = Math.max(
      ...twoLines(r.p.name)
        .split("\n")
        .map((line) => line.length),
    );
    return `<span class="cv-sa">${faceHtml(r.p, src)}</span><div class="lab">${logo(r.p.team)}${slot}</div><div class="fn${most > 9 ? " long" : ""}${most > 14 ? " huge" : ""}" title="${esc(r.p.name)} ${esc(r.p.oppText ?? "")}">${esc(twoLines(r.p.name))}</div><div class="fs"><b>${K(r.p.salary)}</b> · ${f1(r.v.proj)}</div>`;
  }
  return `<div class="lab">${slot}</div>${ghost ? `<div class="gh" title="${esc(ghost.name)}">${esc(twoLines(ghost.name))}?</div>` : `<div class="fs">${nMen} men</div>`}`;
}

/** The rail's lineup row: slot, his name (or open), salary, projection. rep: an open slot after the first, whose average repeats it (hidden on the desktop). */
export const railRow = (slot, r, avg, ghost, rep = false) =>
  `<span class="lab">${slot}</span>${r ? `<span class="who">${logo(r.p.team)}<span data-fit="${esc(r.p.name)}">${esc(r.p.name)}</span> <small>${esc(r.p.oppText ?? "")}</small></span><b>${K(r.p.salary)}</b><span class="pp">${f1(r.v.proj)}</span>` : ghost ? `<span class="who g" title="A finish's pick, not locked">${logo(ghost.team)}<i data-fit="${esc(ghost.name)}">${esc(ghost.name)}</i> <small>${esc(ghost.opponent ?? "")}</small></span><b class="g">${K(ghost.salary)}</b><span class="pp g">${f1(ghost.projection)}</span>` : `<span class="who e">open</span><b class="e${rep ? " rep" : ""}">${K(avg)} avg</b><span class="pp"></span>`}`;

/** A finish's card: its name, total projection and money left, then who goes in which slot. The shape is left to a hover (constellation.css). */
export const finishInner = (f, byRow) => {
  // The lineup's floor beside its points: with Cash built on floor the fits are ranked by it, so a later fit can show more points. No figure where any man's floor is unknown.
  const floors = (f.men ?? []).map((m) => m.floor ?? byRow(m.dk_id)?.p.floor),
    floor = floors.length && floors.every(Number.isFinite) ? floors.reduce((t, v) => t + v, 0) : null;
  const shape = f.shape ? esc(f.shape === "mixed" ? "mixed salaries" : f.shape) : "";
  const row = (slot, id) => {
    const r = byRow(id),
      p = r?.p,
      name = p?.name ?? "?",
      sal = Number.isFinite(p?.salary) ? money(p.salary) : "—";
    return `<span><b>${slot}</b>${logo(p?.team)}<span class="nm${name.length > 19 ? " long" : ""}">${esc(name)}</span><small><i class="sal">${sal} · </i>${esc(p?.oppText ?? p?.opponent ?? "")}</small><em class="pj">${f1(r?.v?.proj ?? p?.projection)}</em></span>`;
  };
  return `<div class="t"${shape ? ` title="${shape}"` : ""}><b>${esc(f.kind)}</b><span class="num">${f1(f.total)} pts</span><small>${floor === null ? "" : `floor ${f1(floor)} · `}${leftText(f.left)} left${shape ? `<span class="shp"> · ${shape}</span>` : ""}</small></div><div class="pk">${SLOTS.map(
    (s, i) => (f.seat[i] ? row(s, f.seat[i]) : ""),
  ).join("")}</div>`;
};
