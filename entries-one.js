// One of the new lineups by itself on the Entries page: its men with a lock and a leave-out on each, every man of the slate beside them with the
// same two, and the lineups rolled around them to pick from. Pure: HTML and the decisions behind it. The presses are entries-one-acts.js; a
// roll, a pick and a lock are the rolls' own (entries-reopt-acts.js), so what he does here is on its card there and the other way round.
// ui is the page's own state (entries-main.js E); ui.one is this screen's:
//   name   the lineup; from: "list" or "rolls", where Back goes
//   men    every man of the slate as the server's pool gives them, null until it is here; sign: what they were read for
//   pos    the position shown, null for all; find: what is typed in the search box
import { esc, isOutMan } from "./lsw-common.js?v=7c2b0eddae84";
import { ICON, logo, money, statusBadge } from "./board-util.js?v=7c2b0eddae84";
import { OUT_TAG, nameLink, shortName } from "./card-row.js?v=7c2b0eddae84";
import { SALARY_CAP } from "./slots.js?v=7c2b0eddae84";
import { cardHtml, kindOf } from "./entries-cards.js?v=7c2b0eddae84";
import { cash, cashInGpp, heldWhy, playsOf, plural, shortNames } from "./entries-plan.js?v=7c2b0eddae84";
import { noteHtml, notesAt } from "./entries-notes.js?v=7c2b0eddae84";
import { settingsButton } from "./entries-reo-settings.js?v=7c2b0eddae84";
import {
  FIVE,
  GONE_MAN,
  againHtml,
  brokenHtml,
  cameTo,
  choiceCard,
  footHtml,
  goneFrom,
  goneNames,
  isRolling,
  isTouched,
  nameOf,
  runHtml,
  shortOf,
  showingOf,
  shownOf,
  toldHtml,
  varianceHtml,
  whyAgain,
} from "./entries-reopt.js?v=7c2b0eddae84";

const POSITIONS = ["PG", "SG", "SF", "PF", "C", "G", "F"];
const SUB = 60; // letters of contest names that stand in the strip

const draftOf = (M, ui) => M.draft.names.find((d) => d.name === ui.one.name);
const modeOf = (name) => (kindOf(name) === "cash" ? "Cash" : "GPP");

/** The versions to pick from, as places in d.versions: the newest roll first, the best of each roll first. */
export const choicesOf = (d) =>
  d.versions
    .map((v, at) => ({ roll: v.roll, at }))
    .sort((a, b) => b.roll - a.roll || a.at - b.at)
    .map((x) => x.at);

/**
 * The one bright thing: "back" (this lineup cannot change), "run" (how far a roll is), "roll" (never rolled, his men changed since, or the one
 * shown can no longer go in and no newer one can), "use" (he picked one), or "pick:<at>" (the best of the last roll waits for his pick).
 */
export function oneBright(M, ui) {
  const d = draftOf(M, ui),
    n = nameOf(M, d.name);
  if (isRolling(M, ui)) return "run";
  if (!n || heldWhy(n)) return "back";
  if (isTouched(d, ui)) return "roll";
  const best = choicesOf(d)[0];
  if (whyAgain(M, d)) return best !== d.showing && !whyAgain(M, d, d.versions[best], false) ? `pick:${best}` : "roll";
  if (d.picked) return "use";
  return d.versions.length ? `pick:${best}` : "roll";
}

/** What his locks leave: { locked, open, spend, each }. The men who stay in their slots are locked too. spend is null when a locked man has no salary, each when no slot is open or the locked men are over the cap (spend below 0). */
export function roomLeft(lineup, fixed, locks, men) {
  const stay = new Set([...fixed, ...(lineup ?? []).filter((id) => id != null && men[id]?.started), ...locks]),
    pay = [...stay].map((id) => men[id]?.salary),
    open = Math.max(0, 8 - stay.size),
    spend = pay.every(Number.isFinite) ? SALARY_CAP - pay.reduce((s, x) => s + x, 0) : null;
  return {
    locked: stay.size,
    open,
    spend,
    each: open && spend >= 0 && spend != null ? Math.floor(spend / open) : null,
  };
}

const plain = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase();

/** The men the list beside the lineup shows: by position and by what he typed, the highest projection first, those whose games have started last. */
export function poolMen(men, { pos = null, find = "" } = {}) {
  const want = plain(find).trim();
  return men
    .filter((m) => (pos == null || m.roster_positions.includes(pos)) && plain(m.name).includes(want))
    .sort(
      (a, b) =>
        (a.frozen != null) - (b.frozen != null) ||
        (b.proj ?? -1) - (a.proj ?? -1) ||
        a.name.localeCompare(b.name, "en"),
    );
}

/** Every man this screen can name, by id: the pool's, and over them the men of his lineups. */
const menOf = (M, ui) => ({ ...Object.fromEntries((ui.one.men ?? []).map((m) => [m.dk_id, m])), ...M.men });

/** The lock and the leave-out of one man. */
function padsHtml(M, ui, d, m) {
  const name = esc(d.name),
    id = esc(m.dk_id),
    who = esc(m.name),
    lock = d.locks.includes(m.dk_id),
    taken = M.draft.takeOut.includes(m.dk_id),
    out = taken || d.excludes.includes(m.dk_id),
    off = isRolling(M, ui) || heldWhy(nameOf(M, d.name) ?? { block: "gone" }) != null;
  const why = taken ? "Taken out of these lineups before they were rolled" : null;
  return `<span class="en-two"><button class="en-pad${lock ? " on" : ""}" data-a="padlock" data-v="${name}" data-n="${id}" aria-pressed="${lock}" aria-label="Lock ${who}" title="${why ?? (lock ? "Locked in. Click to let him go." : "Lock him in")}"${off || taken ? " disabled" : ""}>${ICON.lock}</button><button class="en-pad no${out ? " on" : ""}" data-a="leaveOut" data-v="${name}" data-n="${id}" aria-pressed="${out}" aria-label="Leave out ${who}" title="${why ?? (out ? "Left out. Click to let him in again." : "Leave him out")}"${off || taken ? " disabled" : ""}>${ICON.x}</button></span>`;
}

// ---------- the lineup he builds around ----------
/** The men he locked or left out who are not in the lineup shown, a row each, so nothing he set is out of sight. */
function otherMen(M, ui, d, lineup, men) {
  const row = (id) => {
    const m = men[id] ?? { dk_id: id, name: GONE_MAN };
    return `<div class="en-other"><span>${m.team ? logo(m.team, "sm") : ""}${esc(shortOf(men, id))}${isOutMan(m) ? OUT_TAG : ""}</span>${padsHtml(M, ui, d, m)}</div>`;
  };
  const part = (words, ids) => (ids.length ? `<h3>${words}</h3>${ids.map(row).join("")}` : "");
  const away = (ids) => [...new Set(ids)].filter((id) => !lineup?.includes(id));
  return `${part("Also locked", away(d.locks))}${part("Also left out", away([...M.draft.takeOut, ...d.excludes]))}`;
}

function lineupHtml(M, ui, d, men, bright) {
  const n = nameOf(M, d.name) ?? { lineup: null, fixed: [] },
    at = showingOf(d, ui.five),
    v = shownOf(d, ui.five),
    lineup = v?.lineup ?? n.lineup,
    room = roomLeft(n.lineup, n.fixed, d.locks, men),
    gone = goneFrom(n.lineup, lineup),
    again = whyAgain(M, d, v),
    off = isRolling(M, ui) || heldWhy(n) != null,
    modes = [modeOf(d.name)],
    set = d.locks.length + d.excludes.length;
  const figure = (words, value) => `<span>${words} <b>${value}</b></span>`;
  const roll = isRolling(M, ui)
    ? runHtml(M, ui, bright === "run")
    : `<button class="en-btn en-dl${bright === "roll" ? " go" : " ol"}" data-a="rollOneFive" data-v="${esc(d.name)}"${off ? " disabled" : ""}>Roll ${FIVE}${d.versions.length ? " more" : ""}</button>`;
  return cardHtml(
    {
      title: "Build around",
      kind: kindOf(d.name),
      lineup,
      men,
      proj: v ? v.proj : n.proj,
      salary: v ? v.salary : n.salary,
      fixed: n.fixed,
      came: cameTo(n.lineup, lineup),
      again: again?.men,
      dim: new Set([...M.draft.takeOut, ...d.excludes]),
      ctl: (id, m) => (m.missing ? "" : padsHtml(M, ui, d, m)),
      right: at == null ? "The lineup you have now" : `Choice ${at + 1}`,
      sub: `${againHtml(again)}${brokenHtml(v)}`,
      foot: v ? `<span title="${esc(goneNames(M, gone))}">${gone.length} out</span>` : "",
      after: `<div class="en-room">${figure("Locked", room.locked)}${figure("Open", room.open)}${room.spend < 0 ? `<span class="en-over">Over the cap by <b>${cash(-room.spend)}</b></span>` : `${figure("To spend", cash(room.spend))}${figure("Each", cash(room.each))}`}</div>${otherMen(M, ui, d, lineup, men)}<div class="en-acts en-how">${varianceHtml(ui, modes)}${ui.reo ? settingsButton(M, ui, modes) : ""}</div><div class="en-acts">${roll}<button class="en-btn" data-a="clearMen" data-v="${esc(d.name)}" title="Let go every man you locked or left out here"${off || !set ? " disabled" : ""}>Clear locks</button></div>`,
      cls: "one",
    },
    ui,
  );
}

// ---------- every man of the slate ----------
/** The rows of the list; also drawn alone as he types. */
export function poolRowsHtml(M, ui) {
  const d = draftOf(M, ui);
  if (!ui.one.men) return `<p class="en-lead">Reading the players…</p>`;
  const men = poolMen(ui.one.men, ui.one),
    n = nameOf(M, d.name),
    stays = (id) => n?.fixed?.includes(id) === true;
  const row = (m) => {
    const p = { ...ui.rowOf(m.dk_id), dk_id: m.dk_id, name: m.name },
      out = isOutMan(m),
      cls = [
        m.frozen ? "started" : "",
        d.locks.includes(m.dk_id) ? "in" : "",
        d.excludes.includes(m.dk_id) || M.draft.takeOut.includes(m.dk_id) ? "off" : "",
        out ? "isout" : "",
      ];
    const pads =
      m.frozen || stays(m.dk_id)
        ? `<span class="en-lk" title="${stays(m.dk_id) ? "His game has started, so he stays" : `He cannot come in: ${esc(m.frozen)}`}">${ICON.lock}</span>`
        : padsHtml(M, ui, d, m);
    return `<div class="en-pr ${cls.filter(Boolean).join(" ")}">${pads}<span class="en-who">${m.team ? logo(m.team, "sm") : ""}${nameLink(p, "", "", shortName(m.name))}${out ? OUT_TAG : statusBadge(p)}</span><span>${esc(m.positions.join("/"))}</span><b>${m.salary == null ? "—" : money(m.salary)}</b><b>${m.proj == null ? "—" : m.proj.toFixed(1)}</b><b>${m.value == null ? "—" : m.value.toFixed(2)}</b></div>`;
  };
  return men.length ? men.map(row).join("") : `<p class="en-lead">No player like that on this slate</p>`;
}

function poolHtml(M, ui) {
  const { pos, find } = ui.one;
  const tab = (p) =>
    `<button class="en-pos${pos === p ? " on" : ""}" data-a="poolPos" data-v="${p ?? ""}" aria-pressed="${pos === p}">${p ?? "All"}</button>`;
  return `<section class="en-pool"><input type="text" data-seek="1" placeholder="Search a player" aria-label="Search a player" autocomplete="off" spellcheck="false" value="${esc(find)}"><div class="en-poss">${[null, ...POSITIONS].map(tab).join("")}</div>${notesAt(M, ui, "pool").map(noteHtml).join("")}<div class="en-prs" data-keep="pool"><div class="en-pr en-head"><span></span><span>Player</span><span>Pos</span><span>Salary</span><span>Proj</span><span>Value</span></div><div id="enPool">${poolRowsHtml(M, ui)}</div></div></section>`;
}

// ---------- the lineups to pick from ----------
function choicesHtml(M, ui, d, bright) {
  const at = choicesOf(d),
    words = isRolling(M, ui) ? `finding ${FIVE}` : at.length > 1 ? "newest first" : "";
  return `<section class="en-found"><header><h2>${at.length ? plural(at.length, "choice") : "Choices"}</h2><span class="en-lead">${words}</span></header><div class="en-cards">${at.map((i) => choiceCard(M, ui, d, i, bright === `pick:${i}`)).join("")}</div></section>`;
}

// ---------- the view ----------
function stripHtml(M, ui, d, bright) {
  const { contests, count } = playsOf(M, d.name, cashInGpp(M, ui.kept)),
    short = shortNames(M.contests),
    names = M.draft.names.map((x) => x.name),
    i = names.indexOf(d.name);
  const plays = contests.map((c) => short.get(c.name)).join(" · "),
    where = plays.length > SUB || !plays ? "" : ` · ${plays}`;
  const step = (to, words) => (to ? `<button class="en-btn" data-a="oneOf" data-v="${esc(to)}">${words}</button>` : "");
  const back = ui.one.from === "list" ? "‹ Back to the list" : `‹ Back to the ${names.length}`;
  return `<div class="en-strip en-onestrip ${kindOf(d.name)}"><button class="en-btn${bright === "back" ? " go" : ""}" data-a="oneBack">${back}</button><h2>${esc(d.name)}</h2><span class="en-lead" title="${esc(contests.map((c) => c.name).join("\n"))}">${plural(count, "entry", "entries")}${esc(where)}</span>${step(names[i - 1], `‹ ${esc(names[i - 1] ?? "")}`)}${step(names[i + 1], `${esc(names[i + 1] ?? "")} ›`)}<span class="en-gap"></span>${ui.lockHtml()}<button class="en-btn en-dl${bright === "use" ? " go" : " ol"}" data-a="useOne"${d.picked && !isRolling(M, ui) && !whyAgain(M, d) ? "" : " disabled"}>Use this lineup</button></div>`;
}

export function oneView(M, ui, bright) {
  const d = draftOf(M, ui),
    n = nameOf(M, d.name),
    men = menOf(M, ui);
  const why = (n && heldWhy(n)) ?? (d.why ? (d.versions.length ? d.why : `No new lineup: ${d.why}`) : null);
  const said = why ? noteHtml({ key: `still:${why}`, kind: "warn", lines: [why] }) : "";
  return `${stripHtml(M, ui, d, bright)}${toldHtml(M, ui)}${ui.closed.has(`still:${why}`) ? "" : said}${notesAt(M, ui, `card:${d.name}`).map(noteHtml).join("")}<div class="en-one1">${lineupHtml(M, ui, d, men, bright)}${poolHtml(M, ui)}${choicesHtml(M, ui, d, bright)}</div>${footHtml(M, ui, [d])}`;
}
