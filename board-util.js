// Small helpers shared by the board page and the optimizer panel.
import { isKnownTeam } from "./teams.js?v=3fe2aa63f6dc";
import { isQD, questionNow } from "./cash-rank.js?v=3fe2aa63f6dc";
import { oddsLabel, oddsHover } from "./q-odds.js?v=3fe2aa63f6dc";
import { doubtfulNow } from "./figures.js?v=3fe2aa63f6dc";

/** G71: real pixels in one design pixel (1/16 rem): 1 at a 16px root (1920 wide), 1.333 at 2560. For the few JS offsets and limits written in design pixels; 1 outside a browser. */
export const remScale = () =>
  typeof document === "undefined" || typeof getComputedStyle !== "function"
    ? 1
    : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;

export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
/** A man's name that opens his player card (board.js reads data-dk-id from any click, so the click reaches no row action); plain text when he has no id. tag: the element, cls: extra classes. A keyboard user reaches it by Tab and opens it with Enter or Space (board.js). One copy for every screen. */
export const nameOpen = (name, id, tag = "span", cls = "") =>
  id != null
    ? `<${tag} class="nml${cls ? ` ${cls}` : ""}" data-dk-id="${esc(id)}" tabindex="0" role="button" title="Open ${esc(name)}'s card">${esc(name)}</${tag}>`
    : `<${tag}${cls ? ` class="${cls}"` : ""}>${esc(name)}</${tag}>`;
/** The same for a man who is on the slate's Out list and so has no dk_id: board.js finds him by name and team (data-out-name, data-out-team). shown: the text when it is shorter than his name. */
export const outNameOpen = (name, team, tag = "span", cls = "", shown = name) =>
  `<${tag} class="nml${cls ? ` ${cls}` : ""}" data-out-name="${esc(name)}" data-out-team="${esc(team)}" tabindex="0" role="button" title="Open ${esc(name)}'s card">${esc(shown)}</${tag}>`;
/** A console man's name: the card by id when he is on the board, by name and team when he is an Out-list man (board false, or an id made as "x-name"). */
export const consoleNameOpen = (p, shown, tag = "span", cls = "") =>
  p && (p.board === false || String(p.id).startsWith("x-"))
    ? outNameOpen(p.name, p.team, tag, cls, shown)
    : nameOpen(shown, p?.id ?? null, tag, cls);
/** A data warning (a string, or { player, field, values } from the slate checks) as one plain sentence; never raw JSON. Pure. */
export function warningText(c) {
  if (typeof c === "string") return c;
  if (c === null || typeof c !== "object") return String(c);
  const shown = (v) => (v === null || v === undefined ? "none" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const vals = Object.entries(c.values ?? {});
  if (c.field === "unknown out status" && c.player && vals.length === 1)
    return `${c.player} is on the out list, but his status there is ${shown(vals[0][1])}, not Out.`;
  const list = vals.map(([k, v]) => `${k.replace(/_/g, " ")} ${shown(v)}`).join("; ");
  return `${c.player ? `${c.player}: ` : ""}${c.field ?? "conflict"}${list ? ` (${list})` : ""}.`;
}
export const money = (n) => "$" + n.toLocaleString("en-US");
/** A figure at one decimal; null when it is not a number. */
export const dec1 = (v) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : null);
/** The nearest whole minute as a number, or null when there is no figure. Display only: stored and computed minutes stay exact. */
export const wholeMin = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
/** The one shown form of a minutes figure (Adam 5:49 PM 12-14: every minutes figure to the nearest whole minute): its text, or null. Every place that draws minutes uses this. */
export const wholeText = (v) => {
  const w = wholeMin(v);
  return w === null ? null : String(w);
};
/** A change in minutes as shown (Adam 5:49 PM 12-14): whole minutes with its sign, "0" for none. */
export const sgnMin = (v) => {
  const w = wholeMin(v);
  return w === null ? null : w === 0 ? "0" : (w > 0 ? "+" : "") + w;
};
// What the board marks as Adam's own (Adam 11-12): a number a send wrote from news or the engine (the row's `auto`, set by the server's overrides merge) is a plain
// figure; the amber marker, "Yours" and an enabled reset belong to a number he set. Rows carry `ovr` / `base_minutes` for both; these three tell them apart.
/** A typed projection of his (not one a news or engine send wrote). */
export const hisProj = (p) => p?.ovr?.projection != null && !p?.auto?.proj;
/** Minutes of his (typed or from his own console marks), not ones a news or engine send wrote. */
export const hisMin = (p) => p != null && "base_minutes" in p && !p?.auto?.min;
/** Anything on the row that is his (marked, "Yours"): his projection or ownership, his bump, his minutes. */
export const hasHis = (p) => hisProj(p) || hisMin(p) || p?.ovr?.proj_own != null || Boolean(p?.ovr?.steps);
/** What a board reset clears on the row (Adam 11-12): a projection, ownership or bump typed on the board. Never a figure the console or news wrote, his console minutes and marks included; those change in the console. */
export const boardTyped = (p) => (hisProj(p) && !p?.auto?.pin) || p?.ovr?.proj_own != null || Boolean(p?.ovr?.steps);

/** Whose figure the board shows for a man: "Yours" (typed or bumped), "Ours" (our minutes engine), "TwoGun", or "" when the pull does not say. kind: "proj" or "min". (G62: no ambiguous source on the card.) */
export function figSourceWord(p, kind) {
  if (kind === "min" ? hisMin(p) : hisProj(p) || p?.ovr?.steps) return "Yours";
  return p?.proj_source === "ours" ? "Ours" : p?.proj_source === "twogun" ? "TwoGun" : "";
}

/** A selector that finds the same control after a redraw: its tag and data attributes, data-count aside (a thumbs button's count
 *  changes with each press). Null for a control with no data attributes. */
export function focusSelector(a) {
  const attrs = [...a.attributes].filter((t) => t.name.startsWith("data-") && t.name !== "data-count");
  return attrs.length
    ? a.tagName.toLowerCase() + attrs.map((t) => `[${t.name}="${CSS.escape(t.value)}"]`).join("")
    : null;
}

/** Runs draw(), which replaces `root`'s inside, and puts the keyboard focus (and a text box's caret) back on the same control:
 *  the one with the same tag and data attributes, data-count aside (a thumbs button's count changes with each press). A control
 *  with no data attributes, or gone after the redraw, keeps nothing. */
export function keepFocus(root, draw) {
  const a = typeof document === "undefined" ? null : document.activeElement; // the tests draw with no page
  if (!a) {
    draw();
    return;
  }
  const sel = a !== root && root.contains(a) ? focusSelector(a) : null;
  const start = sel && a.tagName === "INPUT" && a.type === "text" ? a.selectionStart : null,
    end = start == null ? null : a.selectionEnd;
  draw();
  if (!sel) return;
  const el = root.querySelector(sel);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (start != null) el.setSelectionRange(start, end);
}

/** Team logo, or a text chip for a team code the logo folder does not have. */
export function logo(team, cls = "") {
  if (!isKnownTeam(team))
    return `<span class="chipx ${cls}" title="No logo for ${esc(team)}">${esc(team ?? "?")}</span>`;
  return `<img class="logo ${cls}" src="logos/${esc(team)}.svg" alt="${esc(team)}">`;
}

// Every time the app shows is US Eastern, labelled "ET" (Adam's ruling, 2026-10-29). Stored stamps stay as their source
// wrote them (TwoGun writes Central, "Thu, Oct 29, 10:22 AM CT"); the conversion happens here, at display, through the
// time-zone database (Intl), never by adding an hour by hand, so it stays right across daylight-saving changes.
const ET_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const etTime = (ms) => ET_TIME.format(ms).replace(/[  ]/g, " ") + " ET";

/** An ISO stamp with an offset ("2026-10-29T11:38:32-04:00") shown in Eastern time: "11:38 AM ET".
 *  Display only; the stored stamp is untouched. Null when the stamp has no offset or cannot be read. */
export function isoToEastern(s) {
  const ms = isoMs(s);
  return ms == null ? null : etTime(ms);
}
/** An ISO stamp with an offset -> its UTC instant in milliseconds; null when it has no offset or cannot be read. */
function isoMs(s) {
  if (typeof s !== "string" || !/T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/.test(s)) return null;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const DOW = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const ZONE_FMT = new Map();
const OFFSETS = new Map(); // "<zone>|<instant>" -> its offset, which never changes: a board load asks for the same few tips hundreds of times
const OFFSETS_KEPT = 2000;
/** Milliseconds a time zone is ahead of UTC at instant `ms` (negative west of Greenwich), read from Intl. */
function zoneOffset(ms, timeZone) {
  const key = `${timeZone}|${ms}`;
  let off = OFFSETS.get(key);
  if (off === undefined) {
    off = readZoneOffset(ms, timeZone);
    if (OFFSETS.size >= OFFSETS_KEPT) OFFSETS.clear();
    OFFSETS.set(key, off);
  }
  return off;
}
function readZoneOffset(ms, timeZone) {
  if (!ZONE_FMT.has(timeZone))
    ZONE_FMT.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      }),
    );
  const p = Object.fromEntries(
    ZONE_FMT.get(timeZone)
      .formatToParts(ms)
      .map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
/** A wall-clock time in a zone -> the UTC instant. Two passes, so a time just after a daylight-saving change lands right. */
function wallToUtc(y, mon, d, h, mi, timeZone) {
  const wall = Date.UTC(y, mon, d, h, mi);
  const first = wall - zoneOffset(wall, timeZone);
  return wall - zoneOffset(first, timeZone);
}

/** TwoGun's Central stamp ("Thu, Oct 29, 7:00 PM CT") -> "8:00 PM ET". The stamp has no year: of the year `refMs`
 *  (default now) falls in on Central time, the one before and the one after, it is the one whose calendar puts that date on
 *  the stamp's weekday and whose instant is nearest `refMs`. Null when the stamp is not in that form or no nearby year fits. */
export function centralToEastern(s, refMs = Date.now()) {
  const ms = centralToMs(s, refMs);
  return ms == null ? null : etTime(ms);
}

const WALL_ZONE = { C: "America/Chicago", E: "America/New_York" };
/** A year-less wall-time stamp ("Thu, Oct 29, 7:00 PM CT" or "... ET") in one of `zones` (letters of WALL_ZONE) -> the UTC
 *  instant in milliseconds, with the year chosen as centralToEastern says (the reference year read in the stamp's zone). */
function wallStampToMs(s, refMs, zones) {
  const m =
    typeof s === "string"
      ? /^(?:([A-Za-z]{3})[a-z]*,?\s+)?([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{1,2}):(\d{2})\s?([AP])M\s+([CE])[DS]?T$/i.exec(
          s.trim(),
        )
      : null;
  if (!m || !zones.includes(m[7].toUpperCase())) return null;
  const timeZone = WALL_ZONE[m[7].toUpperCase()];
  const mon = MON[m[2].toLowerCase()],
    day = +m[3],
    hr = +m[4],
    mi = +m[5];
  const dow = m[1] ? DOW[m[1].toLowerCase()] : undefined;
  if (mon === undefined || (m[1] && dow === undefined) || hr < 1 || hr > 12 || mi > 59) return null;
  const h = (hr % 12) + (m[6].toUpperCase() === "P" ? 12 : 0);
  const ref = new Date(refMs + zoneOffset(refMs, timeZone)).getUTCFullYear();
  const fits = (y) => {
    const d = new Date(Date.UTC(y, mon, day));
    return d.getUTCDate() === day && (dow === undefined || d.getUTCDay() === dow);
  };
  const options = [ref - 1, ref, ref + 1].filter(fits).map((y) => wallToUtc(y, mon, day, h, mi, timeZone));
  if (!options.length) return null;
  return options.reduce((a, b) => (Math.abs(b - refMs) < Math.abs(a - refMs) ? b : a));
}

/** An instant as the connector writes times: "Mon, Nov 2, 6:00 PM CT" (Central, day unpadded). Its one copy, here so the site's browser modules load it
 *  (the salary file's reader, server/slate/salary-file.js; Adam 10:21 AM 12-09); tools/twogun_row.mjs re-exports it. */
export function centralText(ms) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod} CT`;
}

/** TwoGun's Central stamp -> the UTC instant in milliseconds, with the year chosen as centralToEastern says; null when unreadable. */
export function centralToMs(s, refMs = Date.now()) {
  return wallStampToMs(s, refMs, "C");
}

/** A tip time as the slate file stores it -> the UTC instant in milliseconds: TwoGun's Central stamp, the same form in
 *  Eastern ("Thu, Oct 29, 8:00 PM ET"; same year rule), or an ISO stamp with an offset. Null for anything else (missing,
 *  a bare time with no date, or a form that cannot be placed on the clock safely). */
export function tipMs(s, refMs = Date.now()) {
  return wallStampToMs(s, refMs, "CE") ?? isoMs(s);
}

/** Games in the order they tip, by the real time (as text "12:00" falls after "2:30"); a game with no readable tip goes last, and a tie goes by the game's name. Pure. */
export function byTip(games, refMs = Date.now()) {
  const at = (g) => tipMs(g.tip, refMs) ?? Number.MAX_SAFE_INTEGER;
  return [...games].sort((a, b) => at(a) - at(b) || String(a.game).localeCompare(String(b.game)));
}

/** The slate's own date (from its name, "2026-10-29-main") at noon UTC: the reference that settles the year of a year-less
 *  stamp, the same one the board page uses. Null when the name carries no date. */
export function slateRefMs(slateName) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-/.exec(String(slateName ?? ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 12) : null;
}

/** A slate's stamp writer: tipWhen(name)(stamp) is shortTime against the slate's date (today's clock when the name has none). */
export const tipWhen = (slateName) => {
  const ref = slateRefMs(slateName) ?? Date.now();
  return (s) => shortTime(s, ref);
};

/** tipWhen, with the day in front when the stamp is from another Eastern day than the slate's ("Dec 24, 1:20 PM ET"): a bare time reads as today's. Null in, null out. */
export function datedStamp(stamp, slateName) {
  const t = tipWhen(slateName)(stamp),
    ms = tipMs(stamp, slateRefMs(slateName) ?? Date.now());
  if (!t || ms == null) return t;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));
  if (day === String(slateName ?? "").slice(0, 10)) return t;
  return `${new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(ms))}, ${t}`;
}

/** Any stamp the slate file carries -> its time in Eastern: "Thu, Oct 29, 7:00 PM CT" -> "8:00 PM ET", an ISO stamp with
 *  an offset -> "11:38 AM ET", an Eastern wall time ("... 8:00 PM ET") keeps its time. Anything else is returned as the
 *  file wrote it, because it cannot be converted safely. Null in, null out. */
export function shortTime(s, refMs = Date.now()) {
  if (typeof s !== "string" || !s) return null;
  const et = centralToEastern(s, refMs);
  if (et) return et;
  const e = s.match(/(\d{1,2}:\d{2}\s?[AP]M)\s+E[DS]?T\s*$/i);
  if (e) return `${e[1]} ET`;
  return isoToEastern(s) ?? s;
}

const ET_FULL = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
/** An instant as Eastern words with its day: "Fri, Nov 6, 2:45 PM ET". Null when it is not a number. Pure. */
export function etStamp(ms) {
  if (!Number.isFinite(ms)) return null;
  const p = Object.fromEntries(ET_FULL.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod} ET`;
}

/** TwoGun's stamp ("Fri, Nov 6, 1:37 PM CT", maybe with a parenthesis after) as "Fri, Nov 6, 2:37 PM ET"; the clock alone when the conversion crosses midnight. Null when missing. Pure.
 *  The one converter for every stamp of TwoGun's that is shown or written in words (pull answers, log lines, commit messages, tool lines). */
export function twogunStamp(text, refMs = Date.now()) {
  if (typeof text !== "string" || !text.trim()) return null;
  const clean = text.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const t = shortTime(clean, refMs);
  if (!t) return null;
  const m = clean.match(/^([A-Za-z]{3},\s+[A-Za-z]{3}\s+\d{1,2}),\s*(\d{1,2}):\d{2}\s*([AP]M)\s+CT$/i),
    et = t.match(/^(\d{1,2}):\d{2} ([AP]M) ET$/);
  if (!m || !et) return t;
  const h24 = (h, ap) => (Number(h) % 12) + (/p/i.test(ap) ? 12 : 0);
  return h24(et[1], et[2]) < h24(m[2], m[3]) ? t : `${m[1]}, ${t}`;
}
/** A stamp for words: Eastern when it can be converted, else exactly as written; "time missing" is the caller's. */
export const stampWords = (text, refMs = Date.now()) =>
  twogunStamp(text, refMs) ?? (typeof text === "string" && text.trim() ? text.trim() : null);

export const ICON = {
  lock: '<svg viewBox="0 0 16 16" style="width:0.8125rem;height:0.8125rem"><path fill="currentColor" d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2h.5A1 1 0 0 1 13 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.5zm1.5 0h4V5a2 2 0 0 0-4 0v2z"/></svg>',
  x: '<svg viewBox="0 0 16 16" style="width:0.75rem;height:0.75rem"><path stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 4l8 8M12 4l-8 8"/></svg>',
  bolt: '<svg viewBox="0 0 16 16" style="width:0.875rem;height:0.875rem"><path fill="currentColor" d="M9.5 1L3 9h4l-1 6 6.5-8h-4z"/></svg>',
};

const INJ = {
  probable: ["P", "var(--gr)"],
  questionable: ["Q", "var(--bl)"],
  doubtful: ["D", "var(--or)"],
  out: ["OUT", "var(--rd)"],
  in: ["In", "var(--gr)"],
}; // OUT spelled out (Adam 4:32 PM 11-19: "under the excluded tab with an OUT chip")
/** A Questionable man's badge with the way he leans and his odds of playing (q-odds.js oddsLabel): "Q/P 80%" in Probable's green, "Q/Q 55%" in Questionable's blue, "Q/D 30%" in Doubtful's orange; a
 *  plain "Q" when his odds are not known. The title says who has him Questionable, then why the odds are what they are. */
export function oddsBadge(odds, source) {
  const { text, lean } = oddsLabel(odds);
  return `<span class="st${text.length > 1 ? " w odds" : ""}" style="background:${INJ[lean][1]}" title="${esc(odds?.state === "ok" ? oddsHover(odds) : `Questionable (${source})\n${oddsHover(odds)}`.trim())}">${esc(text)}</span>`;
}

/** Injury-status letter badge in Basketball Monster's colours (P green, Q blue, D orange, O red); other statuses show
 *  their first letter dimmed. The title keeps the full word. Missing status renders nothing. */
export function injBadge(status, source = "injury report") {
  const s = String(status ?? "").trim();
  if (!s) return "";
  const [text, bg] = INJ[s.toLowerCase()] ?? [s[0].toUpperCase(), "var(--dim)"];
  return `<span class="st${text.length > 1 ? " w" : ""}" style="background:${bg}" title="${esc(s)} (${esc(source)})">${esc(text)}</span>`;
}

/** The back-to-back dot beside a man's name (Adam 11-14: a colour, no chip): orange on the second night, blue when his team plays again tomorrow; the flags come from server/slate/back-to-back.js. */
export const restDot = (p) =>
  p?.rest_b2b2nd
    ? `<i class="b2bdot b2b2" title="${esc(p.team ?? "")} played last night: second night of a back-to-back"></i>`
    : p?.rest_plays_tomorrow
      ? `<i class="b2bdot b2b1" title="${esc(p.team ?? "")} plays again tomorrow: first night of a back-to-back"></i>`
      : "";

/** A man's status badge as the board shows it: his own call, else the news-aware word when the console's mark carries one (inj: { word, note }), else Out when our minutes engine has him not playing (our own
 *  feeds; TwoGun's status is never shown, Adam 11-19), then his MR chip (mrChip). The Player list row, the
 *  lineup rows and the card share it. */
let marksOf = null;
/** The page gives the badge its own way to a man's board mark (board-marks.js of), once (board.js): a screen that hands statusBadge no news ruling gets the board's, so every screen shows the same tag and
 *  none can leave the news out (Adam 12:04 PM 01-01: everything reads from the app). */
export const setBadgeMarks = (of) => {
  marksOf = of;
};
export const statusBadge = (p, inj = null, settled = false) => {
  if (inj == null && !settled && marksOf && p?.dk_id != null) {
    const m = marksOf(p.dk_id);
    inj = m?.inj ?? null;
    settled = Boolean(m?.settled);
  }
  // One Q for a Questionable from either source (cash-rank.js questionNow), unless his news word is another status (Out, Doubtful win) or a confirmed start settled the tag.
  const other = Boolean(p?.his) || Boolean(inj?.word && !isQD(inj.word)),
    q = other
      ? { question: null, settled: null }
      : questionNow(p, inj?.word, { settled, note: inj?.note ?? null, nowMs: Date.now() });
  if (q.question) return questionBadge(p, inj, q);
  return statusBadgeBase(p, q.settled ? null : inj);
};
const statusBadgeBase = (p, inj) =>
  (p?.his === "in"
    ? injBadge("In", "you put him In")
    : p?.his === "out"
      ? injBadge("Out", "you put him Out")
      : inj
        ? injBadge(inj.word, `Monster news${inj.note ? `: ${inj.note}` : ""}`)
        : p?.ours?.playing === false
          ? injBadge(
              doubtfulNow(p) ? "Doubtful" : "Out",
              withWhen(p.ours.marks?.status?.text ?? "not playing tonight on our own injury feeds", p.inj_status?.at),
            )
          : statusWordBadge(p.inj_status)) + minutesChips(p);
// Made once: every row and card asks for this, and a date formatter built on each call was the largest script cost of a redraw.
const WHEN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
/** "12/24, 3:15 PM ET" for an ISO time; null without one. */
const whenWords = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? `${WHEN.format(t)} ET` : null;
};
const withWhen = (text, iso) => {
  const when = whenWords(iso);
  return when ? `${text}, ${when}` : text;
};
/** The tag for every man the badges above leave without one (server/minutes/inj-status.js: each man always has a status, with its source and time): Probable, a Questionable no Q chip took, or
 *  In, which is a small dim tag, since most men are In (R38: minor items small and dim). Nothing for a row made before the status was carried. */
export const statusWordBadge = (s) => {
  if (!s?.word) return "";
  const hover = `${s.word}: ${withWhen(s.src ?? "source not recorded", s.at)}`;
  if (s.word === "In") return ""; // most men are In: no tag on them (Adam 1:02 AM 12-25: "In" beside everyone is not helpful)
  const [text, bg] = INJ[s.word.toLowerCase()] ?? [s.word[0], "var(--dim)"];
  return `<span class="st${text.length > 1 ? " w" : ""}" style="background:${bg}" title="${esc(hover)}">${esc(text)}</span>`;
};
/** The chips after his status letter: his minutes limit, and his team's minutes failed (minutes/board.js applyOurs; landmine 12, Adam 12-15). */
const minutesChips = (p) =>
  mrChip(p?.ours?.mr) + (p?.min_failed ? `<span class="st w mnf" title="${esc(p.min_failed)}">No min</span>` : "");

/** A man's badge where the cash ranks show him (the Cash ranks' cards, the Constellation tab): statusBadge's, but a Questionable tag (cash-rank.js questionNow: { question, settled }) is always one Q,
 *  whichever source says it, with his odds of playing (oddsBadge, from question.odds). statusBadge knows only the news, so a Questionable from the NBA report alone would show nothing there, and his own
 *  In would hide it while the man still can't be a lock. A tag a confirmed start has settled shows no Q. */
export const questionBadge = (p, inj, { question = null, settled = null } = {}) =>
  question
    ? (p?.his === "in" ? injBadge("In", "you put him In") : "") +
      oddsBadge(
        question.odds,
        question.src === "news"
          ? `Monster news${inj?.note ? `: ${inj.note}` : ""}`
          : `NBA injury report${p?.nba_reason ? `: ${p.nba_reason}` : ""}`,
      ) +
      minutesChips(p)
    : statusBadgeBase(p, settled === "news" ? null : inj);

/** The line on a team whose depth chart is behind its games or lists an Out man as a starter (server/slate/depth-refresh.js chartFaults): "" with none. T: the Console's team. Drawn where
 *  minutesFailedHtml is, so it sits on the team beside its five. */
export const depthFaultHtml = (T) =>
  Array.isArray(T?.depth_faults) && T.depth_faults.length
    ? `<div class="rnote cfail">${esc(T.depth_faults.join(". "))}</div>`
    : "";

/** The red line on a team whose minutes failed, the engine's own error in its hover; "" for any other team. T: the Console's team. The Scenario view and the
 *  Console's team page both draw it (landmine 12, Adam 12-15). */
export const minutesFailedHtml = (T, code) =>
  T?.minutes_failed
    ? `<div class="rnote cfail" title="${esc(T.tier?.missing ?? "")}">Our minutes failed for ${esc(code)}: these are TwoGun's numbers, and nothing is sent.</div>`
    : "";

/** The minutes-restriction chip (Adam 1:34 PM 11-19): "MR" styled like the status letter in its own colour (--mrc, every theme), the cap and its source note in the title; "" with none. mr: the engine's
 *  restriction (minutes/board.js applyOurs: p.ours.mr; the Console: its tier inputs). cls: the board's letter badge, or the Console's outlined chip ("nwc nchip mrc"). */
export function mrChip(mr, cls = "st mrc") {
  if (!mr || typeof mr !== "object" || typeof mr.words !== "string") return "";
  const title = `${mr.words}${mr.typed ? "; your typed minutes stand over it" : ""}${mr.text ? `. Note: ${mr.text}` : ""}`;
  return `<span class="${esc(cls)}" title="${esc(title)}">MR</span>`;
}

/**
 * The header's Board and Injuries stamps from a slate file's as_of_by_source. A connector-built slate keeps them under
 * board.csv / get_nba_projections / get_nba_slate; a database-row slate keeps them under twogun_row, whose injury_report
 * is the report's bare Central stamp from the row's meta.report (no source suffix, so the stamp parser reads it), or null
 * when the row gives none (`injuriesAbsent`: the header says "missing" rather than a dash).
 */
export function topStamps(slate) {
  const by = slate?.as_of_by_source ?? {};
  const row = by.twogun_row ?? null;
  const injuries = by.get_nba_slate?.injury_report ?? row?.injury_report ?? null;
  return {
    board: by["board.csv"]?.updated ?? by.get_nba_projections?.last_updated ?? row?.updated ?? null,
    injuries,
    injuriesAbsent: injuries === null && row !== null,
  };
}
