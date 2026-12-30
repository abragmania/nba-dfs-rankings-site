// The Log tab's pure half (Adam 6:05 PM 11-21: "simply logs every (projection-related) change made ... It's searchable and you can filter by team"; 12-27: one line a player, where he began and where he
// is now): the grouping, the filters, the search and the markup.
// The lines come from GET /api/slate/<slate>/change-log (server/slate/change-log.js), newest first. Nothing here reads the page or the network; log-tab.js draws and listens.
import { isNum } from "./is-num.js?v=6b33e77a20ac";
import { esc, logo } from "./board-util.js?v=6b33e77a20ac";

/** The By filter's choices, in order: key -> label. */
export const BY_FILTERS = Object.freeze([
  ["all", "All"],
  ["you", "You"],
]);
const KIND_WORD = { out_in: "In / Out", role: "Role", minutes: "Minutes", projection: "Projection", thumb: "Thumb" };
/** The most player lines drawn at once; the rest are counted at the foot (G62) and a search or filter narrows them. */
export const ROW_CAP = 1500;
/** A move's size (Adam 11:35 AM 11-30: "highlight the ones where something major changes vs these tiny/minor changes"): big at or past these, small under SMALL_MOVE on both. */
export const BIG_MINUTES = 3.0; // minutes: big on its own
export const BIG_MINUTES_FLOOR = 2.0; // minutes: big when also BIG_MINUTES_SHARE of the from
export const BIG_MINUTES_SHARE = 0.2; // of the minutes' from
export const BIG_POINTS = 3.0; // DK points of projection: big on its own
export const BIG_POINTS_FLOOR = 1.5; // DK points: big when also BIG_POINTS_SHARE of the from
export const BIG_POINTS_SHARE = 0.1; // of the projection's from
export const SMALL_MOVE = 1.0; // minutes and DK points
/** The most other men a reason names; the rest are counted on it ("and 2 more"). */
export const REASON_MEN = 3;

/** What changed, in words: "Projection (GPP)". Pure. */
export const whatWord = (r) => `${KIND_WORD[r.kind] ?? r.kind}${r.mode ? ` (${r.mode})` : ""}`;
/** A from or to value as shown: a number to one decimal, a word as it is, a missing one as an em dash. Pure. */
export const valueText = (v) => (typeof v === "number" ? v.toFixed(1) : v == null || v === "" ? "—" : String(v));

const ET_TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const ET_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
const ET_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
/** A line's time in Eastern: "6:12 PM", with the weekday when it is not the day of `refIso` (the newest line). Pure. */
export function timeText(iso, refIso = null) {
  const ms = Date.parse(iso ?? "");
  if (!Number.isFinite(ms)) return "—";
  const t = ET_TIME.format(ms).replace(/[  ]/g, " ");
  const ref = Date.parse(refIso ?? "");
  return Number.isFinite(ref) && ET_DATE.format(ms) !== ET_DATE.format(ref) ? `${ET_DAY.format(ms)} ${t}` : t;
}

const diff = (a, b) => (isNum(a) && isNum(b) ? Math.round((b - a) * 100) / 100 : null); // to the hundredth, so a 3.0 move is 3.0 and not 2.9999
/** A move from `from` to `to`, to one decimal with its sign ("+0.4", "−1.8", "0.0"); "—" for In/Out, role or a missing figure. Pure. */
export function moveText(r) {
  const d = diff(r?.from, r?.to);
  return d === null ? "—" : d > 0 ? `+${d.toFixed(1)}` : d < 0 ? `−${(-d).toFixed(1)}` : "0.0";
}

/** A move (absolute) is big: `at` or more, or `floor` or more and `share` or more of its from (a from of 0 or missing is judged on `at` alone). Pure. */
const bigMove = (move, from, at, floor, share) =>
  move !== null &&
  (move >= at ||
    (move >= floor && isNum(from) && from !== 0 && move >= Math.round(share * Math.abs(from) * 100) / 100));

/**
 * How big a change is: "big" when he went In or Out or his role changed; his minutes moved BIG_MINUTES or more, or BIG_MINUTES_FLOOR or more and BIG_MINUTES_SHARE or more of their from (a
 * minutes line's own move, else min_from to min_to, judged the same way); or his projection moved BIG_POINTS or more, or BIG_POINTS_FLOOR or more and BIG_POINTS_SHARE or more of its from
 * (the lead's render of 11-29: a bench man's 1.3 to 1.7 is not big). "small" when the projection moved under SMALL_MOVE and the minutes under SMALL_MOVE (or are missing); otherwise "normal". Pure.
 */
export function changeSize(r) {
  if (r?.kind === "out_in" || r?.kind === "role") return "big";
  const own = diff(r?.from, r?.to),
    isMin = r?.kind === "minutes";
  const min = isMin ? own : diff(r?.min_from, r?.min_to),
    proj = isMin ? null : own;
  const m = min === null ? null : Math.abs(min),
    p = proj === null ? null : Math.abs(proj);
  if (bigMove(m, isMin ? r.from : r?.min_from, BIG_MINUTES, BIG_MINUTES_FLOOR, BIG_MINUTES_SHARE)) return "big";
  if (bigMove(p, r?.from, BIG_POINTS, BIG_POINTS_FLOOR, BIG_POINTS_SHARE)) return "big";
  return (p === null || p < SMALL_MOVE) && (m === null || m < SMALL_MOVE) ? "small" : "normal";
}

const uniq = (list) => [...new Set(list)];
const isMark = (r) => r.kind === "start" || r.kind === "roster";
const isRole = (r) => r.kind === "out_in" || r.kind === "role";
const isPoints = (r) => r.kind === "projection" || r.kind === "thumb";
/** A change Adam made himself: his board and card edits, and a Console send or reverse he pressed ("your ..."; an automatic send is not his). Pure. */
const isYours = (r) => r.by === "you" || (r.by === "console" && /^your /.test(r.why ?? ""));
const idOf = (r) => r.dk_id ?? r.name ?? null;

/** First to current: the `from` of the earliest pair that has one and the `to` of the latest that has one; null where never recorded. pairs oldest first. Pure. */
const span = (pairs) => ({
  first: pairs.find((p) => isNum(p.from))?.from ?? null,
  now: pairs.findLast((p) => isNum(p.to))?.to ?? null,
});
/** A row's minutes before and after: a minutes line's own figures, else the ones logged beside it. Pure. */
const minutesOf = (r) =>
  r.kind === "minutes"
    ? { from: isNum(r.from) ? r.from : r.min_from, to: isNum(r.to) ? r.to : r.min_to }
    : { from: r.min_from, to: r.min_to };

/**
 * His projection, first to current, as [{ mode, first, now }]: one entry with mode null when Cash and GPP never parted (or ended alike from the same start); otherwise one a mode that was
 * recorded, each its own run of the lines for both and the lines for it alone. rows oldest first. Pure.
 */
function projectionOf(rows) {
  const points = rows.filter(isPoints);
  if (!points.length) return [];
  if (!points.some((r) => r.mode)) return [{ mode: null, ...span(points) }];
  const runs = ["Cash", "GPP"]
    .map((mode) => [mode, points.filter((r) => !r.mode || r.mode === mode)])
    .filter(([, list]) => list.length)
    .map(([mode, list]) => ({ mode, ...span(list) }));
  const [a, b] = runs;
  return b && a.first === b.first && a.now === b.now ? [{ ...a, mode: null }] : runs;
}

const lastName = (name) => {
  const parts = String(name ?? "").split(" ");
  const tail = /^(Jr\.?|Sr\.?|II|III|IV|V)$/.test(parts.at(-1)) ? 2 : 1;
  return parts.slice(-tail).join(" ");
};
/** A role as the app's screens write it: "B+" is Bench+. Pure. */
const roleText = (v) => (v === "B+" ? "Bench+" : valueText(v));
const otherWord = (r) =>
  r.kind === "out_in"
    ? r.to === "Out"
      ? "out"
      : r.to === "In"
        ? "in"
        : String(r.to)
    : r.to === "starter"
      ? "starts"
      : r.to === "bench"
        ? "to the bench"
        : r.from === "starter"
          ? "to the bench" // a starter who lost his place, whatever bench role he fell to
          : `to ${roleText(r.to)}`;
const ownWord = (r) =>
  r.to === "starter"
    ? "Starting"
    : r.kind === "role"
      ? `To ${r.to === "bench" || r.from === "starter" ? "the bench" : roleText(r.to)}`
      : String(r.to);

const ROLE_RANK = { bench: 0, "B+": 1, starter: 2 };
/** Which way a man's news moves his teammates' figures: 1 (he went Out or down the rotation: they rise), -1 (back In or up it: they fall), 0 (neither can be said). Pure. */
const lift = (r) => {
  if (r.kind === "out_in") return r.to === "Out" ? 1 : r.to === "In" ? -1 : 0;
  if (r.from in ROLE_RANK && r.to in ROLE_RANK) return Math.sign(ROLE_RANK[r.from] - ROLE_RANK[r.to]);
  return r.to === "bench" ? 1 : r.to === "starter" ? -1 : 0;
};

/**
 * For each moment and team, the men who went In or Out or changed role (In/Out says it when both did), the one whose projection moved most first: Map "at|team" -> [{ id, name, word }]. Pure.
 */
function statusNews(rows) {
  const events = new Map();
  for (const r of rows) {
    if (idOf(r) === null) continue;
    const key = `${r.at}|${r.team ?? ""}`;
    if (!events.has(key)) events.set(key, new Map());
    const men = events.get(key);
    if (!men.has(idOf(r))) men.set(idOf(r), { id: idOf(r), name: r.name ?? r.dk_id, role: null, far: 0 });
    const m = men.get(idOf(r));
    if (isRole(r) && (!m.role || r.kind === "out_in")) m.role = r;
    if (isPoints(r)) m.far = Math.max(m.far, Math.abs(diff(r.from, r.to) ?? 0));
  }
  return new Map(
    [...events].map(([key, men]) => [
      key,
      [...men.values()]
        .filter((m) => m.role)
        .sort((a, b) => b.far - a.far)
        .map((m) => ({ id: m.id, name: m.name, word: otherWord(m.role), lift: lift(m.role) })),
    ]),
  );
}

/** Other men's news as words: at most REASON_MEN named (by last name, in full when two share one), those with the same news together: "Awaka, Sellers, Hawkins out and 2 more". Pure. */
function othersWords(others) {
  if (!others.length) return "";
  const short = (m) =>
    others.filter((o) => lastName(o.name) === lastName(m.name)).length > 1 ? m.name : lastName(m.name);
  const named = others.slice(0, REASON_MEN),
    more = others.length - named.length;
  const groups = uniq(named.map((m) => m.word)).map((word) => {
    const men = named.filter((m) => m.word === word);
    return `${men.map(short).join(", ")} ${word === "starts" && men.length > 1 ? "start" : word}`;
  });
  return `${groups.join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

/** One moment's own move: its projection lines' (of `mode` where it has any), else its minutes'. Pure. */
function stepOf(points, min, mode) {
  const ofMode = points.filter((r) => !mode || !r.mode || r.mode === mode),
    s = span(ofMode.length ? ofMode : points);
  return diff(s.first, s.now) ?? diff(min.from, min.to) ?? 0;
}

/**
 * One moment of one man: what changed and why, only when the why is about a player: "your change" for Adam's own; else his own change of status or role (`own`), then other men's of his team at
 * that moment whose news would move him the way he moved (`others`); else "". `names` holds those men's full names, for the search. rows: his lines of that moment; mode: the run his line is
 * judged by. Pure.
 */
function changeOf(rows, news, mode) {
  const minLine = rows.find((r) => r.kind === "minutes"),
    pick = (side) => (minLine ? [minLine, ...rows] : rows).map((r) => minutesOf(r)[side]).find(isNum) ?? null;
  const points = rows.filter(isPoints),
    min = { from: pick("from"), to: pick("to") },
    step = stepOf(points, min, mode),
    yours = rows.some(isYours),
    status = rows.find((r) => r.kind === "out_in") ?? rows.find((r) => r.kind === "role"),
    own = status ? ownWord(status) : "";
  const named = yours
    ? []
    : (news ?? []).filter((m) => m.id !== idOf(rows[0]) && m.lift !== 0 && m.lift === Math.sign(step));
  const others = othersWords(named);
  return {
    at: rows[0].at,
    roles: rows.filter(isRole),
    points,
    min,
    step,
    yours,
    own,
    others,
    reason: yours ? "your change" : [own, others].filter(Boolean).join("; "),
    names: named.map((m) => m.name),
  };
}

/** A man Out or back In with no figure that moved: his status, first to current, stands where the figures would; else null. Pure. */
const bareStatus = (rows, points, min) => {
  const list = rows.filter((r) => r.kind === "out_in");
  return !points && list.length && !diff(min.first, min.now) ? { from: list[0].from, to: list.at(-1).to } : null;
};

/**
 * The closed line's reason: the one that moved him most in the direction the whole line moved (net, by the run `lead`), the steps that share a reason added up, so five small edits of Adam's
 * outweigh one larger step; "" when the steps that name no player moved him most. A line that ended where it began takes his
 * own latest change of status or role, else "". Pure.
 */
function lineReason(changes, net) {
  if (!net) return changes.findLast((c) => c.own)?.own ?? "";
  const total = new Map();
  for (const c of changes)
    if (Math.sign(c.step) === Math.sign(net)) total.set(c.reason, (total.get(c.reason) ?? 0) + Math.abs(c.step));
  return [...total].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** The words a search looks through for one player's line: what it and his opened changes show, and the full names of the men his reasons name. Pure. */
const haystack = (line, rows) =>
  [
    line.name,
    line.team,
    ...line.changes.flatMap((c) => [c.reason, ...c.names]),
    ...rows.flatMap((r) => [
      whatWord(r),
      valueText(r.from),
      valueText(r.to),
      valueText(r.min_from),
      valueText(r.min_to),
      moveText(r),
      moveText(r).replace("−", "-"),
    ]),
    ...line.proj.flatMap((p) => {
      const move = moveText({ from: p.first, to: p.now });
      return [valueText(p.first), valueText(p.now), move, move.replace("−", "-")];
    }),
  ]
    .join(" ")
    .toLowerCase();

/**
 * One line a player (team and id; an update that names no player keeps a line of its own), the latest change first, then the larger projection move: { key, team, name, dk_id, at, proj
 * (projectionOf), min ({ first, now }), status (bareStatus), reason (lineReason), big, changes (oldest first: changeOf) }. The start and roster lines are the foot's. Filters: the team chips (a Set of codes;
 * empty: every team), By ("you": only Adam's changes to him, first to last) and the search (every word somewhere in his line). Grouped before any cap. Pure.
 */
export function playerLines(rows, { q = "", teams = new Set(), by = "all" } = {}) {
  const chrono = (rows ?? [])
    .filter((r) => !isMark(r))
    .reverse()
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const news = statusNews(chrono);
  const men = new Map();
  for (const r of chrono) {
    if ((teams.size && !teams.has(r.team)) || (by === "you" && !isYours(r))) continue;
    const key = `${r.team ?? ""}|${idOf(r) ?? `at ${r.at}`}`;
    if (!men.has(key)) men.set(key, []);
    men.get(key).push(r);
  }
  const words = String(q ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const far = (line) => Math.max(0, ...line.proj.map((p) => Math.abs(diff(p.first, p.now) ?? 0)));
  return [...men]
    .reverse() // a tie keeps the log's own order
    .map(([key, list]) => {
      const last = list.at(-1),
        proj = projectionOf(list),
        min = span(list.map(minutesOf));
      const moved = (p) => diff(p.first, p.now) ?? 0,
        lead = [...proj].sort((a, b) => Math.abs(moved(b)) - Math.abs(moved(a)))[0];
      const changes = uniq(list.map((r) => r.at)).map((at) =>
        changeOf(
          list.filter((r) => r.at === at),
          news.get(`${at}|${list[0].team ?? ""}`),
          lead?.mode,
        ),
      );
      const big =
        list.some(isRole) ||
        [...proj, { first: null, now: null }].some(
          (p) =>
            changeSize({ kind: "projection", from: p.first, to: p.now, min_from: min.first, min_to: min.now }) ===
            "big",
        );
      const line = {
        key,
        team: last.team,
        name: last.name ?? last.dk_id ?? null,
        dk_id: last.dk_id ?? null,
        at: last.at,
        proj,
        min,
        status: bareStatus(list, proj.length, min),
        reason: lineReason(changes, lead ? moved(lead) : (diff(min.first, min.now) ?? 0)),
        big,
        changes,
      };
      return { line, list };
    })
    .filter(({ line, list }) => {
      if (!words.length) return true;
      const hay = haystack(line, list);
      return words.every((w) => hay.includes(w));
    })
    .map(({ line }) => line)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || far(b) - far(a));
}

/** The teams the chips offer: the slate's (its board), then any a line names that the board does not, sorted. Pure. */
export function chipTeams(slateTeams, rows) {
  const out = new Set(slateTeams ?? []);
  for (const r of rows ?? []) if (r.team) out.add(r.team);
  return [...out].sort();
}

/** The direction of a move, for its colour: "up", "dn" or "". Pure. */
const dirOf = (from, to) =>
  typeof from === "number" && typeof to === "number"
    ? to > from
      ? "up"
      : to < from
        ? "dn"
        : ""
    : to === "Out"
      ? "dn"
      : to === "In"
        ? "up"
        : "";

/** The top bar: search, team chips with logos (All first), the By filter. Pure. */
export function barHtml({ q = "", teams = [], on = new Set(), by = "all" }) {
  const chip = (t) =>
    `<button class="chip tchip${on.has(t) ? " on" : ""}" data-lgteam="${esc(t)}" title="Only ${esc(t)}'s changes (click again to drop)">${logo(t, "xs")}${esc(t)}</button>`;
  const byChip = ([k, label]) => `<button class="lg-by${by === k ? " on" : ""}" data-lgby="${k}">${label}</button>`;
  return (
    `<div class="lg-bar"><input id="lgSearch" class="lg-search" type="search" placeholder="Search player, team or words" value="${esc(q)}" autocomplete="off" spellcheck="false">` +
    `<div class="lg-teams"><button class="chip tchip lg-all${on.size ? "" : " on"}" data-lgteam="" title="Every team">All</button>${teams.map(chip).join("")}</div>` +
    `<span class="lg-k">By</span><span class="lg-bys">${BY_FILTERS.map(byChip).join("")}</span></div>`
  );
}

const arrowHtml = (from, to) => {
  const d = dirOf(from, to);
  return `<span class="lg-f">${esc(valueText(from))}</span><span class="lg-ar ${d}">→</span><span class="lg-to ${d}">${esc(valueText(to))}</span>`;
};
const figureHtml = (from, to) => (from === null && to === null ? "—" : arrowHtml(from, to));
const moveHtml = (from, to) => `<span class="${dirOf(from, to)}">${esc(moveText({ from, to }))}</span>`;
const modeHtml = (mode, html) => `<span class="lg-md">${mode ? `<i>${esc(mode)}</i> ` : ""}${html}</span>`;

/** The seven cells of a row: time, team, player, why, projection, minutes, move. `runs` are [{ mode, from, to }]; `status` (bareStatus) stands for them, with no move. Pure. */
const cellsHtml = ({ at, team, who, why, runs, min, status }) =>
  `<td class="lg-at">${at}</td><td class="lg-tm">${team}</td><td class="lg-nm">${who}</td><td class="lg-why">${esc(why)}</td>` +
  `<td class="lg-pj">${status ? arrowHtml(status.from, status.to) : runs.length ? runs.map((p) => modeHtml(p.mode, figureHtml(p.from, p.to))).join("") : "—"}</td>` +
  `<td class="lg-mn">${figureHtml(min.from, min.to)}</td>` +
  `<td class="lg-n lg-mv">${status ? "" : runs.length ? runs.map((p) => moveHtml(p.from, p.to)).join(" / ") : "—"}</td>`;

/** An opened change's reason: what his status or role went from and to, then "your change" or the other men it came of. Pure. */
const changeWords = (c) =>
  [...c.roles.map((r) => `${valueText(r.from)} to ${valueText(r.to)}`), c.yours ? "your change" : c.others]
    .filter(Boolean)
    .join("; ");

/** One player's line, and under it each of his changes when it is open. Pure. */
function lineHtml(line, ref, open) {
  const { name, dk_id, team } = line;
  const nm = dk_id
    ? `<span class="nm" role="button" tabindex="0" data-dk-id="${esc(dk_id)}">${esc(name)}</span>`
    : esc(name ?? "—");
  const top =
    `<tr class="lg-man${line.big ? " lg-big" : ""}${open ? " open" : ""}" data-lgline="${esc(line.key)}" tabindex="0" aria-expanded="${open}">` +
    `${cellsHtml({
      at: `<span class="lg-car">${open ? "▾" : "▸"}</span>${esc(timeText(line.at, ref))}`,
      team: team ? `${logo(team, "xs")}<b>${esc(team)}</b>` : "—",
      who: nm,
      why: line.reason,
      runs: line.proj.map((p) => ({ mode: p.mode, from: p.first, to: p.now })),
      min: { from: line.min.first, to: line.min.now },
      status: line.status,
    })}</tr>`;
  if (!open) return top;
  return (
    top +
    line.changes
      .map((c) => {
        const status = bareStatus(c.roles, c.points.length, { first: c.min.from, now: c.min.to });
        return `<tr class="lg-chg">${cellsHtml({
          at: esc(timeText(c.at, ref)),
          team: "",
          who: c.points.some((r) => r.kind === "thumb") ? "Thumb" : "",
          why: changeWords(c),
          runs: c.points,
          min: c.min,
          status,
        })}</tr>`;
      })
      .join("")
  );
}

/** The table: one line a player (playerLines), at most ROW_CAP of them; a line whose key is in `open` has its changes under it. ref: the newest line's time, so an older day's line carries its weekday. Pure. */
export function tableHtml(lines, ref = null, open = new Set(), none = false) {
  if (!lines.length) return `<div class="lg-empty">${none ? "No changes yet." : "No change matches."}</div>`;
  const body = lines
    .slice(0, ROW_CAP)
    .map((line) => lineHtml(line, ref, open.has(line.key)))
    .join("");
  const two = lines.some((l) => l.proj.length > 1);
  return (
    `<table class="lg-t${two ? " two" : ""}"><colgroup><col class="c-at"><col class="c-tm"><col class="c-nm"><col class="c-why"><col class="c-pj"><col class="c-mn"><col class="c-mv"></colgroup>` +
    `<thead><tr><th>Time (ET)</th><th>Team</th><th>Player</th><th>Why</th><th>Projection</th><th>Minutes</th><th class="lg-n">Move</th></tr></thead><tbody>${body}</tbody></table>`
  );
}

/**
 * The foot's lines (G64): player lines shown of all, what was not drawn, older changes the answer left in the file (`sent`: how many it carried), bad and repeated lines, when logging began, men new
 * to the log or gone from the board (`marks`: the start and roster lines, oldest first), and the last problem the app kept. Pure.
 */
export function footLines({
  shown,
  total,
  bad = 0,
  repeats = 0,
  older = 0,
  sent = 0,
  marks = [],
  state = "ok",
  writeProblem = null,
}) {
  const lines = [`${shown} of ${total} player${total === 1 ? "" : "s"} shown.`];
  if (shown > ROW_CAP)
    lines.push(
      `Only the ${ROW_CAP} changed most recently are drawn; ${shown - ROW_CAP} more match. Search or pick a team to see them.`,
    );
  if (older)
    lines.push(
      `${older} older line${older === 1 ? " is" : "s are"} in the log file but not sent to this page (it carries the newest ${sent}), so a first figure here is the first among those.`,
    );
  if (bad)
    lines.push(
      `${bad} line${bad === 1 ? "" : "s"} of the log could not be read and ${bad === 1 ? "is" : "are"} left out.`,
    );
  if (repeats)
    lines.push(
      `${repeats} line${repeats === 1 ? " repeats" : "s repeat"} one already shown (the same change copied in from the other computer) and ${repeats === 1 ? "is" : "are"} shown once.`,
    );
  if (state === "none") lines.push("Nothing has been logged on this slate yet: the first change made sets the base.");
  const cap = (s) => String(s ?? "").replace(/^./, (c) => c.toUpperCase());
  for (const s of [...marks].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)))
    lines.push(`${timeText(s.at)} ET: ${cap(s.why)}.`);
  if (writeProblem) lines.push(`${timeText(writeProblem.at)} ET: ${cap(writeProblem.why)}.`);
  lines.push(
    "Logged: each change to a man's minutes, projection (Cash and GPP where they differ), In or Out and role; a move under 0.1 is not logged.",
  );
  const n = (v) => v.toFixed(1);
  const pct = (v) => `${Math.round(v * 100)}%`;
  lines.push(
    `Highlighted: the bar marks a player who went In or Out or changed role, or whose minutes moved ${n(BIG_MINUTES)} or more (or ${n(BIG_MINUTES_FLOOR)} or more and ${pct(BIG_MINUTES_SHARE)} or more), or whose projection moved ${n(BIG_POINTS)} DK points or more (or ${n(BIG_POINTS_FLOOR)} or more and ${pct(BIG_POINTS_SHARE)} or more), first figure to current. Click a line to see each of his changes. A figure never logged shows —.`,
  );
  return lines;
}

/** The foot. Pure. */
export const footHtml = (lines) => `<div class="lg-foot">${lines.map((l) => `<div>${esc(l)}</div>`).join("")}</div>`;
