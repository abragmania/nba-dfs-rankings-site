// The slates the app's menu and the public site offer (Adam 1:20 PM 12-01: "save the old slates but they don't need to be accessible in the app once
// that night is done"): the current day's alone, offered until the next day's slate exists. Past slates stay saved on disk and in git; every tool that reads
// them (standings, lineup measures, the low-owned study, the lab, back-tests, late swap, contest imports) reads their files as before, and a `?slate=`
// address still opens one (slate-refresh.js pickSlate). Pure: nothing here reads a file; the callers pass what they found, so the app's route and the
// site's bake use one rule (review 12-01, round 2).
//
// The current slate: the newest slate name, from the manifest's lines and the slate folders, that has a slate.json. Names sort as strings, which is by
// date and then by slate key, so a day's main slate comes before its late one ("2026-12-01-main" after "2026-12-01-late") and stays the current one all night. A day
// with a late slate built too offers both, main first: the app adds the late one in its own route (server.js menuSlates), the site's bake by siteScope below.
import { LATE_KEY, activeSlate, isMainSlate } from "./slate-times.js?v=b799add9a32c";

const SLATE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+$/;
const named = (lines) =>
  Array.isArray(lines) ? lines.filter((l) => typeof l?.slate === "string" && SLATE.test(l.slate)) : [];
const lineOf = (lines, slate) => named(lines).find((l) => l.slate === slate) ?? { slate };
/** The name of the late slate of a main slate's day, or null for a name that is not a main slate's. Pure. */
export const lateOf = (main) => (isMainSlate(main) ? `${main.slice(0, 10)}-${LATE_KEY}` : null);

/**
 * { current, entry, names, at }: names, newest first, from the lines and the folders (a folder whose manifest line has not landed yet: a cloud save can
 * leave it for its next run); current, the first with a slate.json (hasFile), or null; entry, its manifest line, or its name alone before the line lands.
 */
export function pickCurrent(lines, folders = [], hasFile = null) {
  const names = [
    ...new Set([
      ...named(lines).map((l) => l.slate),
      ...(Array.isArray(folders) ? folders : []).filter((s) => typeof s === "string" && SLATE.test(s)),
    ]),
  ]
    .sort()
    .reverse();
  const at = typeof hasFile === "function" ? names.findIndex((s) => hasFile(s)) : -1;
  const current = at >= 0 ? names[at] : null;
  return { current, entry: current ? lineOf(lines, current) : null, names, at };
}

/**
 * The slate menu's list (server.js /api/slates): the current slate's entry alone. When no name has a slate.json in view, the newest manifest line. [] for none.
 */
export function currentSlates(lines, { folders = [], hasFile = null } = {}) {
  const { entry } = pickCurrent(lines, folders, hasFile);
  if (entry) return [entry];
  const listed = named(lines);
  return listed.length ? [listed.reduce((a, b) => (b.slate > a.slate ? b : a))] : [];
}

/**
 * The slates the public site's bake works on, by the same rule. { current, entry (its slates.json line); late: { slate, entry } for the late slate of the current one's day, once built, else null;
 * skipped: [{ slate, why }] for each newer name, and that day's late one, with no slate.json (a pull still building: said on the site, G62); past: how many older names are left out (saved, not
 * published) }.
 */
export function siteScope(lines, folders, hasFile) {
  const { current, entry, names, at } = pickCurrent(lines, folders, hasFile);
  const newer = at < 0 ? names : names.slice(0, at),
    older = at < 0 ? [] : names.slice(at + 1);
  const other = older.find((s) => s === lateOf(current)) ?? null,
    built = other !== null && hasFile(other);
  return {
    current,
    entry,
    late: built ? { slate: other, entry: lineOf(lines, other) } : null,
    skipped: [...newer, ...(other && !built ? [other] : [])].map((slate) => ({ slate, why: "no slate.json" })),
    past: older.length - (other ? 1 : 0),
  };
}

/**
 * The public site's answer for the slate menu, from its baked list (site-src/bake.mjs): the one slate as it is; a day with two, both with which is active at nowMs, by the app's own rule and each
 * slate's lock as baked (lock_ms), so a page left open moves with the clock and not with the publish. It carries no `pullable`: the site's press asks the cloud job, which reads the active slate. Pure.
 */
export function siteMenu(list, nowMs) {
  const both = named(list);
  if (both.length < 2) return currentSlates(list);
  const key = activeSlate(
    both.map((l) => ({ key: l.slate.slice(11), lockMs: l.lock_ms ?? null })),
    nowMs,
  );
  return both.map(({ lock_ms: _, ...line }) => ({ ...line, active: line.slate.slice(11) === key }));
}
