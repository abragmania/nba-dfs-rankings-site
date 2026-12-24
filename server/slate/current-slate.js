// The one slate the app's menu and the public site offer (Adam 1:20 PM 12-01: "save the old slates but they don't need to be accessible in the app once
// that night is done"): the current slate alone, offered until the next slate exists. Past slates stay saved on disk and in git; every tool that reads
// them (standings, lineup measures, the low-owned study, the lab, back-tests, late swap, contest imports) reads their files as before, and a `?slate=`
// address still opens one (slate-refresh.js pickSlate). Pure: nothing here reads a file; the callers pass what they found, so the app's route and the
// site's bake use one rule (review 12-01, round 2).
//
// The current slate: the newest slate name, from the manifest's lines and the slate folders, that has a slate.json. Names sort as strings, which is by
// date and then by slate key; this project builds DraftKings' main slate only (router), so a day has one slate. A second slate on one day would sort
// by its key ("2026-12-01-late" before "2026-12-01-main"), not by its lock: revisit this rule if a second slate is ever built.

const SLATE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+$/;
const named = (lines) =>
  Array.isArray(lines) ? lines.filter((l) => typeof l?.slate === "string" && SLATE.test(l.slate)) : [];

/**
 * { current, entry, names, at }: names, newest first, from the lines and the folders (a folder whose manifest line has not landed yet: a cloud save can
 * leave it for its next run); current, the first with a slate.json (hasFile), or null; entry, its manifest line, or its name alone before the line lands.
 */
export function pickCurrent(lines, folders = [], hasFile = null) {
  const listed = named(lines);
  const names = [
    ...new Set([
      ...listed.map((l) => l.slate),
      ...(Array.isArray(folders) ? folders : []).filter((s) => typeof s === "string" && SLATE.test(s)),
    ]),
  ]
    .sort()
    .reverse();
  const at = typeof hasFile === "function" ? names.findIndex((s) => hasFile(s)) : -1;
  const current = at >= 0 ? names[at] : null;
  return {
    current,
    entry: current ? (listed.find((l) => l.slate === current) ?? { slate: current }) : null,
    names,
    at,
  };
}

/**
 * The slate menu's list (server.js /api/slates): the current slate's entry alone. When no name has a slate.json in view, the newest manifest line: the public
 * site's browser holds no slate file until the board asks for one, and its manifest is the baked list, which is already that one line. [] for none.
 */
export function currentSlates(lines, { folders = [], hasFile = null } = {}) {
  const { entry } = pickCurrent(lines, folders, hasFile);
  if (entry) return [entry];
  const listed = named(lines);
  return listed.length ? [listed.reduce((a, b) => (b.slate > a.slate ? b : a))] : [];
}

/**
 * The slates the public site's bake works on, by the same rule. { current, entry (its slates.json line); skipped: [{ slate, why }] for each newer name
 * with no slate.json (a pull still building: said on the site, G62); past: how many older names are left out (saved, not published) }.
 */
export function siteScope(lines, folders, hasFile) {
  const { current, entry, names, at } = pickCurrent(lines, folders, hasFile);
  const newer = at < 0 ? names : names.slice(0, at);
  return {
    current,
    entry,
    skipped: newer.map((slate) => ({ slate, why: "no slate.json" })),
    past: at < 0 ? 0 : names.length - at - 1,
  };
}
