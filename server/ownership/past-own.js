// AB%'s two inputs from his own last slate (Adam 10:49 AM 12-23, question O-17 "both"), read the same in the fit (tools/ownership_fit.mjs) and on the board (solo-live.js applySolo):
//   sticky_chalk: on his last earlier slate where he was on the board and not Out, his real ownership there less what our AB% said for him then, in tens of points, clipped as the
//     past inputs are. "What AB% said then" is always a figure known before that slate's results: the AB% saved at lock (prelock-board.json, server/slate/cash-prelock.js), else
//     (older nights, saved before that record existed) a fit made only on nights before that slate (tools/ownership_fit.mjs saidByFit); never a fit that saw the same night.
//   chalky_boom: 1 when on that slate he was chalky (among the men making up the top CHALK_SHARE of its real ownership, high to low) and his DraftKings points beat our projection
//     then by BOOM_SHARE of it or more; else 0.
// His last earlier slate is the newest night of the fit's nights (the nights with GPP contest results) dated before tonight's. A man with none, or with no AB% then, reads 0, and a
// chalky man with no box points then reads no boom: each counted (G62). Neither input reads tonight's projection, so more projection moves neither (rises.js holds).
// Graded 12-23 held out, the live grade path, AB% as shown on men with 10+ minutes: sticky chalk alone -0.027 points a man on 37 nights (22 nights better, 15 worse); the boom
// at 35% a further -0.008 on 38 nights (23/15); the builder reports of 12-23. Pure.

import { nameKey } from "../lib/names.js?v=31456b886883";

export const PAST_OWN_FEATURES = Object.freeze(["sticky_chalk", "chalky_boom"]);
export const SAID_MIN_NIGHTS = 5; // a night with no AB% saved at lock gets one from a fit only with at least this many nights before it (tools/ownership_fit.mjs pastOwnFit)
export const PAST_OWN_FORMAT = 2; // 2: men keyed by their box man (manKey), no longer by name alone; the boom at 35% of our projection
export const CHALK_SHARE = 0.4; // the men making up the top 40% of the slate's real ownership are its chalk (the 12-23 study's line, its best)
// a boom is his DraftKings points beating our projection then by at least this share of it (Adam 11:08 AM 12-23: "a $3500 guy outperforming by 10 is huge, SGA beating by 10 is
// nothing"): graded 12-23 on 38 nights against 10 points flat, 25% and 50%, and a scaled boom from 25%, 35% held up at every slate size (the builder report of 12-23)
export const BOOM_SHARE = 0.35;
const PAST_CLIP = 3; // tens of points, as features.js clips the past inputs
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const clip = (x) => Math.max(-PAST_CLIP, Math.min(PAST_CLIP, x));

/**
 * His key from night to night, in the fit and on the board alike: his box man as the project's identity resolver found him (past.js box_id: his Basketball-Reference id, else his
 * name on his team), else his name on his team, as past.js boxManKey writes it; never his name alone, so two men of one name on different teams keep their own rows (code review
 * 12-23; Adam 11:17 AM 12-23). m: { box_id, name, team }. Pure.
 */
export const manKey = (m) =>
  typeof m?.box_id === "string" && m.box_id ? m.box_id : `name:${m?.team ?? ""}:${nameKey(String(m?.name ?? ""))}`;

/** The indexes of a slate's chalk: high to low by real ownership, the men until their sum reaches share of the total (the man who crosses it is in). actual: [pct]. Pure. */
export function chalkSet(actual, share = CHALK_SHARE) {
  const a = actual.map((v) => (isNum(v) && v > 0 ? v : 0)),
    tot = a.reduce((s, v) => s + v, 0),
    out = new Set();
  if (!(tot > 0)) return out;
  const order = a.map((_, i) => i).sort((p, q) => a[q] - a[p] || p - q);
  let c = 0;
  for (const i of order) {
    out.add(i);
    c += a[i];
    if (c >= share * tot) break;
  }
  return out;
}

/**
 * One fitted night as later nights read it: { slate, rows: { key: [sticky (null: AB% then unknown), boom (null: chalky with no box points then)] } } over its men not Out with a key.
 * men: [{ key (his box name key), out, proj (our projection then), dk (his DraftKings points then from the box, null with no box minutes) , said (AB% then, null unknown) }];
 * actual: [real pct per man] (the night's graded contest). A key two men of the night share is left out (neither can be told apart later). Pure.
 */
export function nightRecord(slate, men, actual) {
  const chalk = chalkSet(actual),
    rows = {},
    twice = new Set();
  men.forEach((m, i) => {
    if (m.out || typeof m.key !== "string" || !m.key) return;
    if (Object.hasOwn(rows, m.key)) {
      twice.add(m.key);
      return;
    }
    const sticky = isNum(m.said) && isNum(actual[i]) ? clip((actual[i] - m.said) / 10) : null;
    const boom = !chalk.has(i)
      ? 0
      : isNum(m.dk) && isNum(m.proj) && m.proj > 0
        ? m.dk - m.proj >= BOOM_SHARE * m.proj
          ? 1
          : 0
        : null;
    rows[m.key] = [sticky === null ? null : Math.round(sticky * 10000) / 10000, boom];
  });
  for (const k of twice) delete rows[k];
  return { slate, rows };
}

/** The table the fit carries (solo.past_own): { format, by_key: { key: [[slate, sticky, boom]] oldest first } } from nightRecord's records. Pure. */
export function pastOwnTable(records) {
  const by = {};
  for (const r of [...records].sort((a, b) => a.slate.localeCompare(b.slate)))
    for (const [k, v] of Object.entries(r.rows)) (by[k] ??= []).push([r.slate, v[0], v[1]]);
  return { format: PAST_OWN_FORMAT, by_key: by };
}

/** The table cut to what one slate reads: each man's newest entry dated before the slate's day (the public site's bake). Pure. */
export function pastOwnFor(table, slate) {
  const day = String(slate).slice(0, 10),
    by = {};
  for (const [k, list] of Object.entries(table?.by_key ?? {})) {
    const e = list.filter((x) => x[0].slice(0, 10) < day).at(-1);
    if (e) by[k] = [e];
  }
  return { format: PAST_OWN_FORMAT, by_key: by };
}

/** Whether a fit's table can be read: { table } or { problem }. Pure. */
export function checkPastOwn(t) {
  const entryOk = (e) =>
    Array.isArray(e) &&
    e.length === 3 &&
    typeof e[0] === "string" &&
    /^\d{4}-\d{2}-\d{2}-/.test(e[0]) &&
    (e[1] === null || isNum(e[1])) &&
    (e[2] === null || e[2] === 0 || e[2] === 1);
  if (
    !t ||
    typeof t !== "object" ||
    t.format !== PAST_OWN_FORMAT ||
    !t.by_key ||
    typeof t.by_key !== "object" ||
    !Object.values(t.by_key).every((l) => Array.isArray(l) && l.every(entryOk))
  )
    return { problem: "AB%'s table of each man's last slate is not in the format this app reads" };
  return { table: t };
}

/**
 * Each man's PAST_OWN_FEATURES pair for a slate (Out men: null): from his newest entry in the table dated before the slate's day. men: [{ key, out }]. Returns { rows, counts:
 * { no_slate (men playing with no earlier slate), said_unknown (an earlier slate, no AB% then), boom_unknown (chalky then, no box points) } }; each unknown reads 0. Pure.
 */
export function pastOwnInputs(table, men, slate) {
  const day = String(slate).slice(0, 10),
    counts = { no_slate: 0, said_unknown: 0, boom_unknown: 0 };
  const rows = men.map((m) => {
    if (m.out) return null;
    const list = typeof m.key === "string" ? table?.by_key?.[m.key] : null,
      e = Array.isArray(list) ? list.filter((x) => x[0].slice(0, 10) < day).at(-1) : null;
    if (!e) {
      counts.no_slate++;
      return [0, 0];
    }
    if (e[1] === null) counts.said_unknown++;
    if (e[2] === null) counts.boom_unknown++;
    return [e[1] ?? 0, e[2] ?? 0];
  });
  return { rows, counts };
}

/** The PAST_OWN_FEATURES rows prepareNight reads (Out men: null): each man's sticky_chalk and chalky_boom as laid on him (none laid: 0, as unknown). Pure. */
export const pastOwnFeatures = (men) =>
  men.map((m) =>
    m.out ? null : [isNum(m.sticky_chalk) ? m.sticky_chalk : 0, isNum(m.chalky_boom) ? m.chalky_boom : 0],
  );
