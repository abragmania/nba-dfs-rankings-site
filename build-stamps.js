// What a build was made with, and what has changed since (landmines 1, 3 and 4, Adam 12-15). A kept build carries `used`:
//   { build_on (Cash only: "projection" or "floor"), times: { built, pull, figures, overrides, picks, no, working, limits }, figures: { dk_id: [projection, salary] },
//     keys: { picks, no, over, limits, work } }
// times and figures come from the server's answer (lineup/build-used.js), so they are the ones the search scored; keys are the page's
// own lists at the click. It is stored with the build (slate/builds.js), so a reload or another computer still says what changed. Only a
// real change is a line: a pull that moves no shown figure says nothing (R12). `failed` ({ at, why }) marks a build whose mode was built
// again and made no lineups: its lineups stay to read, and no download or save of them goes out until a build works. Pure: no DOM, no storage.
import { esc } from "./board-util.js?v=23b115721437";
import { shortName, isOutNow, totals } from "./card-row.js?v=23b115721437";
import { byIdInMode } from "./mode-rows.js?v=23b115721437";
import { picksMoved, limitsMoved, oversMoved } from "./slate-refresh.js?v=23b115721437";
import { workKey } from "./worklineup.js?v=23b115721437";
import { sentLimits } from "./row-limits.js?v=23b115721437";
import { builtOnOf, effMode } from "./recent-builds.js?v=23b115721437";
import { clockText } from "./out-flags.js?v=23b115721437";

/** The board's rows in `mode`: as they are when it is the mode on show. */
export const rowsIn = (c, mode) =>
  c.noMode != null && c.noMode !== mode && (mode === "Cash" || mode === "GPP") ? byIdInMode(c.byId, mode) : c.byId;

/** His own numbers on the rows, as one text: each man he typed a projection or an ownership for, or gave a thumb. A projection a console send wrote
 *  from the news or the engine (auto.proj, server/slate/overrides.js) is not his: when it moves, the projections part of the line says so. Pure. */
export const hisKey = (rows) =>
  JSON.stringify(
    rows
      .filter((p) => p?.ovr)
      .map((p) => [p.dk_id, p.ovr.steps || 0, p.auto?.proj ? null : (p.ovr.projection ?? null), p.ovr.proj_own ?? null])
      .filter(([, steps, proj, own]) => steps || proj != null || own != null),
  );

/**
 * The page's own lists a build in `mode` is made from, each as one text, null where it is not known or not used (never compared then): the
 * locks and excludes, the NO list, his typed numbers and thumbs, Min % and Max %, and the working lineup. late: a Late Optimize run, which
 * takes no board lock and no working lineup, and reads its own NO list; plain: its Settings off, which reads none of them.
 */
export function keysOf(P, c, mode, { late = false, plain = false } = {}) {
  const picks = c.picksOf ? c.picksOf(mode) : c.picks,
    list = late ? "Late" : mode,
    noKnown = c.noKnown ? c.noKnown(list) : true,
    no = (c.noOf ? c.noOf(list) : late ? null : c.no) ?? null;
  const rows = rowsIn(c, mode);
  const marksGap = [...rows.values()].some((p) => p?.marks_unknown === true);
  return {
    picks: plain || !picks || picks.unreadable ? null : JSON.stringify([late ? [] : picks.locked, picks.excluded]),
    no: plain || !noKnown ? null : JSON.stringify([no ?? []]),
    over: marksGap ? null : hisKey([...rows.values()]),
    limits:
      plain || (P.limBad ?? []).includes(mode) ? null : JSON.stringify(sentLimits(P.limByMode?.[mode] ?? {}, c.byId)),
    work: late || !P.workReady || P.workUnreadable?.[mode] ? null : workKey(P.workByMode?.[mode] ?? []),
  };
}

const dec = (v) => (typeof v === "number" ? v.toFixed(1) : null);
const dollars = (v) => (typeof v === "number" ? `$${v.toLocaleString("en-US")}` : "none");

/** The figures a build was scored on: the whole slate's when the record has them, else (an older build) those of the men in its lineups. */
function figuresOf(b) {
  if (b.used?.figures) return { was: b.used.figures, whole: true };
  const was = {};
  for (const l of b.lineups)
    for (const m of l.men ?? []) if (m?.dk_id != null) was[m.dk_id] = [m.projection ?? null, m.salary ?? null];
  return { was, whole: false };
}

/** Each man whose shown projection or salary is not what the build scored, the men in its lineups first, the biggest move first:
 *  [{ name, mine, text }]. rows: the board's rows now, in the build's mode. */
export function movedFigures(b, rows) {
  const { was, whole } = figuresOf(b),
    mine = new Set(b.lineups.flatMap((l) => l.ids)),
    names = new Map(b.lineups.flatMap((l) => (l.men ?? []).map((m) => [m?.dk_id, m?.name])));
  const out = [];
  for (const [id, [proj, salary]] of Object.entries(was)) {
    const now = rows.get(id),
      name = shortName(now?.name ?? names.get(id) ?? `id ${id}`);
    if (!now) {
      if (mine.has(id) || proj > 0) out.push({ mine: mine.has(id), size: Infinity, text: `${name} off the slate` });
    } else if (dec(proj) !== dec(now.projection)) {
      const size =
        typeof proj === "number" && typeof now.projection === "number" ? Math.abs(now.projection - proj) : Infinity;
      out.push({
        mine: mine.has(id),
        size,
        text: isOutNow(now) ? `${name} now Out` : `${name} ${dec(proj) ?? "none"} → ${dec(now.projection) ?? "none"}`,
      });
    } else if (salary !== (now.salary ?? null))
      out.push({ mine: mine.has(id), size: 0, text: `${name} ${dollars(salary)} → ${dollars(now.salary)}` });
  }
  if (whole)
    for (const [id, p] of rows)
      if (!Object.hasOwn(was, id) && typeof p.projection === "number" && p.projection > 0)
        out.push({ mine: false, size: p.projection, text: `${shortName(p.name ?? id)} added at ${dec(p.projection)}` });
  return out.sort((x, y) => y.mine - x.mine || (y.size === x.size ? 0 : y.size > x.size ? 1 : -1));
}

/** Whether the page's rows show different figures from the ones a build's answer scored (`figures`: { dk_id: [projection, salary] }), by the same test as the "Changed since" line. Pure. */
export const figuresDiffer = (figures, rows) =>
  Boolean(figures) && movedFigures({ used: { figures }, lineups: [] }, rows).length > 0;

/** The figures part of the line: "projections (D. Booker 41.2 → 44.0, P. George now Out, 63 more)", or "" when none moved. */
function figureWords(moved) {
  if (!moved.length) return "";
  const mine = moved.filter((m) => m.mine).length,
    shown = moved.slice(0, mine ? Math.min(2, mine) : 1),
    more = moved.length - shown.length;
  return `projections (${[...shown.map((m) => m.text), ...(more ? [`${more} more`] : [])].join(", ")}${mine ? "" : "; none in these lineups"})`;
}

/** What has changed since build `b`, in a few words each; [] when nothing it read has. P: the panel state; c: the board context. */
export function changesSince(b, P, c) {
  if (!b?.lineups?.length) return [];
  const mode = effMode(b),
    was = b.used?.keys ?? {},
    now = keysOf(P, c, mode, { late: b.mode === "Late", plain: b.late?.plain === true });
  const both = (k) => was[k] != null && now[k] != null;
  const out = [];
  const figs = figureWords(movedFigures(b, rowsIn(c, mode)));
  if (figs) out.push(figs);
  if (both("over") && oversMoved(was.over, now.over, c.byId)) out.push("your own numbers or thumbs");
  if (both("picks")) {
    const part = (k, i) => JSON.stringify([JSON.parse(k)[i] ?? []]);
    if (picksMoved(part(was.picks, 0), part(now.picks, 0), c.byId)) out.push("your locks");
    if (picksMoved(part(was.picks, 1), part(now.picks, 1), c.byId)) out.push("your excludes");
  }
  if (both("no") && picksMoved(was.no, now.no, c.byId)) out.push("your NO list");
  if (both("limits") && limitsMoved(was.limits, now.limits, c.byId))
    out.push(now.limits === "null" ? "your Min % and Max % (none here now)" : "your Min % or Max %");
  if (both("work") && was.work !== now.work) out.push("the working lineup");
  return out;
}

/** "Changed since this build: projections (...), your locks.", or "" when nothing has. */
export function changedLine(b, P, c) {
  const parts = changesSince(b, P, c);
  return parts.length ? `Changed since this build: ${parts.join(", ")}.` : "";
}

/** Why a build ended with no lineups, as one sentence, or "". */
function whyText(why) {
  const t = String(why ?? "")
    .replace(/^Nothing was built: /, "")
    .trim();
  return t && !/[.!?]$/.test(t) ? `${t}.` : t;
}
/** The line over lineups a later build of their mode failed to replace, or "". why: false leaves the reason out (it is already on show). */
export function oldLine(b, { why = true } = {}) {
  if (!b?.failed) return "";
  const said = why ? whyText(b.failed.why) : "";
  return `Old lineups, from before your last change. ${said ? `No new ones: ${said}` : "The last build made none."} Download and Save are off until a build works.`;
}
/** How many old lineups were left out of a file or a save, by mode: "5 old Cash lineups and 1 old GPP lineup". entries: the Lineups tab's built entries. Pure. */
export function oldCount(entries) {
  const by = new Map();
  for (const e of entries) {
    const k = e.b?.mode === "Late" ? "Late" : e.mode;
    by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].map(([k, n]) => `${n} old ${k} lineup${n === 1 ? "" : "s"}`).join(" and ");
}
/** Why a file or a save with build b's lineups is refused, for a message. */
export const oldRefusal = (b, what) => `${what} ${oldLine(b)}`;

/** The two lines a build carries wherever its lineups are shown: the red one while they are old, else the amber one saying what changed. cls: the block's class. */
export function stateHtml(b, P, c, cls, { why = true } = {}) {
  const old = oldLine(b, { why }),
    line = old || changedLine(b, P, c);
  return line ? `<div class="${cls}${old ? " err" : ""}" role="status">${esc(line)}</div>` : "";
}

/** The times of what a build read, for its heading's hover: "Built 6:52 PM on the 6:40 PM pull; projections and minutes 6:52 PM; ...". */
export function timesText(b) {
  const t = b?.used?.times,
    at = (v) => clockText(typeof v === "number" ? v : Date.parse(v ?? ""));
  if (!t)
    return `Built ${clockText(b?.built_at) ?? "at an unknown time"}${b?.used_dropped ? "; what it was built with could not be kept" : ""}`;
  const part = (word, v) => (at(v) ? `${word} ${at(v)}` : null);
  return [
    `Built ${clockText(b.built_at)}${builtOnOf(b) ? ` on ${builtOnOf(b)}s` : ""}`,
    part("pull", t.pull),
    part("minutes and projections", t.figures),
    part("your numbers saved", t.overrides),
    part("locks and excludes saved", t.picks),
    part("NO list saved", t.no),
    part("Min % and Max % sent", t.limits),
    part("working lineup saved", t.working),
  ]
    .filter(Boolean)
    .join("; ");
}

/** A lineup's projection on the board now when it is not the one it was built with ("315.1"), else null (the same, or a man has no figure now). */
export function nowTotal(ids, builtTotal, rows) {
  const t = totals(ids.map((id) => rows.get(id) ?? null)).projection;
  return t == null || typeof builtTotal !== "number" || dec(t) === dec(builtTotal) ? null : dec(t);
}

/** A man on a built card: his row on the board now (who he is, his game, whether he is Out) with the figures the build answered with. */
export function withBuiltFigures(live, built) {
  if (!live || !built) return live ?? built;
  const out = { ...live };
  for (const k of ["salary", "projection", "value", "proj_own", "minutes"]) if (k in built) out[k] = built[k];
  out.floor = built.floor ?? null; // a build from before 12-18 kept none: the floor now never stands beside the projection then
  return out;
}
