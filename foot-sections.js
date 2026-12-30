// The pull dropdown's background sections (Adam 10:00 AM 12-01, his yes to the draft): Sources, Board checks, Box scores, Site build, Notes. Each is one line with a green or amber
// dot until tapped (G64: explanations and counts leave the main view; G62: every count and every reason is still here, none dropped). Pure (tested in node, tests/foot_dropdown.test.mjs);
// pull-now.js draws them and board.js hands in the facts. A section: { key, name, amber, summary, rows: [{ k, v, bad, small }] }.
import { checkFootLines, failCounts, hisPoolLines, oldCheckWords, outPoolCountLine } from "./board-check-foot.js?v=99a4bf66b2f6";
import { isWarning } from "./foot-notes.js?v=99a4bf66b2f6";
import { esc, warningText } from "./board-util.js?v=99a4bf66b2f6";
import { isNum, outFor } from "./figures.js?v=99a4bf66b2f6";

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const section = (key, name, amber, summary, rows) => ({ key, name, amber: Boolean(amber), summary, rows });

/** Sources: the status route's per-source rows (the one source of truth for stamps) and, after them, what only the page knows (Lock, Projection, Numbers). Null with none to show. */
export function sourcesSection(sources, extra = []) {
  const real = (sources ?? []).filter((r) => r.group !== "later"),
    later = (sources ?? []).filter((r) => r.group === "later");
  if (!real.length && !extra.length && !later.length) return null;
  const row = (r) =>
    r.text
      ? { k: r.label, v: r.text, small: r.note ?? "" }
      : {
          k: r.label,
          v: r.note ?? "unknown",
          bad: r.group !== "later",
          kind: r.group !== "later" ? "problem" : "info",
        };
  const rows = [...real.map(row), ...later.map(row), ...extra.map(([k, v, bad]) => ({ k, v, bad: Boolean(bad) }))];
  const bad = rows.filter((r) => r.bad),
    missing = bad.length,
    named =
      bad
        .slice(0, 2)
        .map((r) => r.k)
        .join(", ") + (missing > 2 ? ` +${missing - 2} more` : "");
  return section(
    "sources",
    "Sources",
    missing > 0,
    missing
      ? `Not read: ${named} · ${rows.length - missing} of ${rows.length} read`
      : `${rows.length} of ${rows.length} read`,
    rows,
  ); // the missing one named first, so a cut summary still names it (walk-through 12-01, item 6)
}

/** Board checks: the self-check's head, minutes line and notes, the Out men he put In, and one count line for men the read could not add to the pool (outPoolCountLine; never on the page, Adam 12:57 PM 12-01). Null when the server gave no answer (the public site). */
export function boardChecksSection(bc, hisPool, { site = false, outPool = null, players = null, slate = null } = {}) {
  const slateLines = slateProblemLines(slate),
    hasBc = Boolean(bc) && typeof bc === "object";
  if (!hasBc && !slateLines.length) return null;
  const check = hasBc ? bc : {};
  const left = outPoolCountLine(outPool),
    noRate = noRateLine(players);
  const lines = [
    ...(hasBc ? checkFootLines(site ? { ...bc, exempt_lines: [] } : bc) : []),
    ...hisPoolLines(hisPool),
    ...(left ? [left] : []),
    ...(noRate ? [noRate] : []),
    ...slateLines,
  ];
  const fails = check.failure_lines?.length ?? 0,
    { figures, names } = failCounts(check),
    conflicts = check.conflict_lines?.length ?? 0,
    pool = hisPoolLines(hisPool).filter((l) => l.cls === "bad").length + (left?.n ?? 0);
  const looks = lines.filter((l) => l.cls === "note").length,
    rate = Boolean(check.rate_flag),
    amber = Boolean(check.problem) || fails > 0 || conflicts > 0 || pool > 0 || rate || slateLines.length > 0; // rate: the DK/min watch flagged (Adam 2:59 PM 12-09)
  const old = oldCheckWords(check), // said in the section's one line, so it is read without opening it
    none = hasBc && check.men == null && old !== ""; // no check has finished yet: never "no failures"
  const summary = check.problem
    ? "the self-check could not run"
    : amber
      ? [
          figures ? plural(figures, "figure") + " off" : "",
          names ? plural(names, "name") + " not matched" : "",
          conflicts ? `${conflicts} to settle` : "",
          pool ? plural(pool, "man", "men") + " not in the pool" : "",
          rate ? "DK/min bias to look at" : "",
          slateLines.length ? plural(slateLines.length, "slate problem") : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : none
        ? ""
        : `no failures${looks ? ` · ${looks} to look at` : ""}`; // plain and short, the lines stay shut under it (Adam 12-14)
  const untagged = lines.filter((l) => l.kind !== "problem" && l.kind !== "info").length; // a line with no kind counts as info, and is counted here (G62)
  const said = [summary, untagged ? `${untagged} untagged` : "", old].filter(Boolean).join(" · ");
  return {
    ...section(
      "checks",
      "Board checks",
      amber,
      said,
      // the all-clear and head lines repeat the section's summary, so they are not rows (Adam 12-14)
      lines
        .filter((l) => l.cls !== "ok" && l.cls !== "head")
        .map((l) => ({
          v: l.text,
          bad: l.cls === "bad" || l.cls === "conflict",
          kind: l.kind,
          ...(l.cause ? { cause: l.cause, who: l.who } : {}),
        })),
    ),
  }; // the lines live only here: no dot on the Player list, the Console or the pull chip (Adam 11:06 AM 12-02)
}

/** Box scores: the stale or unknown line and the games-missed line. has: whether the page was given a box freshness at all (the public site is not). Null without. */
export function boxSection(box, missed, has) {
  if (!has) return null;
  const rows = [box?.text, missed?.text].filter(Boolean).map((v, i) => ({
    v,
    bad: i === 0 && Boolean(box?.counted),
    kind: i === 0 && box?.missing ? "problem" : "info",
    short: i === 0 ? box?.missing : undefined,
  })); // only a finished game with no box score on file is a problem (boxNote's `missing`); a missed nightly run or the left-out Cup Final is info (Adam 12-14)
  const amber = rows.some((r) => r.bad);
  return section(
    "box",
    "Box scores",
    amber,
    rows.length
      ? (box?.text ? box.text.split(/ [—-] /)[0] : "all boxes on file") + (missed?.text ? " · games missed noted" : "")
      : "all boxes on file",
    rows,
  );
}

/** Site build: the public site's own inputs line and the cloud foot lines (tools/site_parity.mjs sharedFootNotes, baked into site.json notes, which the site's check carries as exempt lines). Null off the site. */
export function siteSection(bc, site) {
  const lines = site ? (bc?.exempt_lines ?? []) : [];
  if (!lines.length) return null;
  const bad = lines.filter(isWarning).length;
  return section(
    "site",
    "Site build",
    bad > 0,
    bad ? `${plural(bad, "line")} on what was left out` : plural(lines.length, "line"),
    lines.map((v) => ({ v, bad: isWarning(v) })),
  );
}

/** Notes: what is carried from before Cash and GPP were kept apart (carried: [[name, text, bad]]) and every tab's background lines (tabs: footNotes.all()). Null with none. */
export function notesSection(carried, tabs) {
  const rows = [
    ...(carried ?? []).map(([k, v, bad]) => ({ k, v, bad: Boolean(bad) })),
    ...(tabs ?? []).flatMap((t) => [
      ...t.warn.map((v) => ({ k: t.tab, v, bad: true })),
      ...t.rest.map((v) => ({ k: t.tab, v })),
    ]),
  ];
  if (!rows.length) return null;
  const by = new Map();
  for (const r of rows) by.set(r.k, (by.get(r.k) ?? 0) + 1);
  return section(
    "notes",
    "Notes",
    false,
    `${plural(rows.length, "line")} (${[...by].map(([k, n]) => `${k} ${n}`).join(", ")})`,
    rows,
  );
}

/**
 * The Comb% column's foot line (the slate's own_model, server/ownership/live.js combFoot) and AB-Own-Solo%'s (solo_line, server/ownership/solo-live.js soloFoot; Adam 1:10 PM 12-03) as
 * Notes entries under the Player list: a warning when a column is blank or something could not be used. Pure.
 */
export const ownNotes = (own) =>
  [
    [own?.line, own?.warn],
    [own?.solo_line, own?.solo_warn],
  ]
    .filter(([line]) => line)
    .map(([line, warn]) => ({ tab: "Player list", warn: warn ? [line] : [], rest: warn ? [] : [line] }));

/** Positions: the starters the app is unsure where to put, one line a team (console-card.js positionLines), each a problem for the Problems block (Adam 1:45 PM 12-15). Null with none. */
export const positionsSection = (lines) =>
  lines?.length
    ? section(
        "positions",
        "Positions",
        true,
        `${plural(lines.length, "team")} to settle`,
        lines.map((v) => ({ v, bad: true, kind: "problem", cause: "starters", who: [v.split(":")[0]] })), // a line opens with its team's name (five-fit.js unsureLine)
      )
    : null;

/** All the sections the page owns, in order, the nulls dropped (Sources is added by pull-now.js from the status it holds). own: the slate's own_model; positions: console-card.js positionLines. */
export function footSections({
  bc,
  hisPool,
  outPool = null,
  box,
  missed,
  hasBox,
  carried,
  tabs,
  site,
  own = null,
  players = null,
  slate = null,
  positions = [],
}) {
  return [
    positionsSection(positions),
    boardChecksSection(bc, hisPool, { site, outPool, players, slate }),
    boxSection(box, missed, hasBox),
    siteSection(bc, site),
    notesSection(carried, [...(tabs ?? []), ...ownNotes(own)]),
  ].filter(Boolean);
}

/** Whether any section needs a look (kept for its callers; the pull chip's dot is green or red from the Problems block, never amber, Adam 12-14). */
export const anyAmber = (sections) => (sections ?? []).some((s) => s?.amber);

/**
 * The Problems block's sentences from the sections (Adam 12-14): every row a section tagged kind "problem" at its source (a board self-check failure, a depth chart refresh problem, a source not read, a
 * box score missing for a finished game, a man In with minutes but no DK/min of ours), nothing else; a row with no kind is info. A source row reads "Name not read: why". Pure.
 */
export const problemsOf = (sections) => flagsOf(sections).map((f) => f.text);

/** The same rows with what their source said they are: [{ text, cause, who }]. cause: the name pull-causes.js knows it by (null: a row for Details only); who: the men or teams it is about. Pure. */
export function flagsOf(sections) {
  const out = [];
  for (const s of sections ?? [])
    for (const r of s?.rows ?? [])
      if (r?.kind === "problem")
        out.push({
          text: s.key === "sources" ? `${r.k} not read: ${r.v}` : String(r.short ?? r.v),
          cause: r.cause ?? null,
          who: r.who ?? [],
        });
  return out;
}

const TWOGUN_DIFFERS = "TwoGun differs: "; // the same prefix as server/sources/public-slate.js REFERENCE, which this page file cannot import: TwoGun's figure beside the public one the slate uses is reference only, never a problem
const IDENTITY_NOTE = "TwoGun's identity note"; // tools/twogun_row.mjs: TwoGun's own list of men it could not tie to its player file; not a problem of ours (Adam 5:48 PM 12-15)
/** The slate's own problems as Problems lines, { cls: "bad", kind: "problem", text } each (the lines the header's Data warnings button held, Adam 12-15): our minutes problem, the missing notes and any conflict that is not a TwoGun-differs reference. [] with none. Pure. */
export function slateProblemLines(slate) {
  if (!slate || typeof slate !== "object") return [];
  const real = (slate.conflicts ?? []).filter(
    (c) => !(typeof c?.field === "string" && c.field.startsWith(TWOGUN_DIFFERS)),
  );
  const line = (text) => ({ cls: "bad", kind: "problem", text });
  const ours = slate.min_ours_problem,
    lost = /engine failed for|could not be read/.test(ours ?? ""); // a whole team without our minutes; an old slate's retired record or a man or two with none is Details only
  return [
    ...(ours ? [{ ...line(ours), ...(lost ? { cause: "our-minutes" } : {}) }] : []),
    ...(slate.missing ?? [])
      .filter((m) => !(typeof m === "string" && m.startsWith(IDENTITY_NOTE)))
      .map((m) => line(warningText(m))),
    ...real.map((c) => line(warningText(c))),
  ];
}

/** The men In tonight with minutes on our side and no DK/min of ours (the Check chip's (c), player-table.js checkOf), as one Problems line with { cls: "bad", kind: "problem" }, or null with none. Pure. */
export function noRateLine(players) {
  const men = (players ?? []).filter(
    (p) => p?.ours && !outFor(p, { engine: true }) && !isNum(p.ours.rate) && isNum(p.minutes) && p.minutes > 0,
  );
  if (!men.length) return null;
  const names = men
    .slice(0, 4)
    .map((p) => p.name)
    .join(", ");
  return {
    cls: "bad",
    kind: "problem",
    cause: "no-projection",
    who: men.map((p) => p.name),
    text: `${plural(men.length, "man", "men")} projected to play ha${men.length === 1 ? "s" : "ve"} no DK/min of ours, so no projection: ${names}${men.length > 4 ? `, +${men.length - 4} more` : ""}.`,
  };
}

/** A section of ready-made html rows (pull-now.js folds its status blocks this way, Adam 12-14); its summary is its count of lines. rows: html strings; amber: needs a look. */
export const htmlSection = (key, name, rows, amber = false, summary = plural(rows.length, "line")) =>
  rows.length
    ? section(
        key,
        name,
        amber,
        summary,
        rows.map((html) => ({ html })),
      )
    : null;

/** A row in a folded section is red only when it is a problem: an info line (kind "info", set at its source) is never red, whatever its `bad` (Adam, walk-through 12-14, item 6). */
export const redRow = (r) => Boolean(r?.bad) && r.kind !== "info";

/** The sections as html: a button line (dot, name, one-line summary) per section, its rows only while its key is in `open`. fmt escapes a value (pull-now.js hides the weekday on a phone). Pure. */
export function sectionsHtml(sections, open = [], fmt = esc) {
  const row = (r, note) =>
    r.html
      ? r.html
      : `<div class="pnrow${note ? " pnnote" : ""}"><span>${r.k ? esc(r.k) : ""}</span><b${redRow(r) ? ' class="pnmiss"' : ""}>${fmt(r.v)}${r.small ? ` <small>${esc(r.small)}</small>` : ""}</b></div>`;
  return (sections ?? [])
    .map((s) => {
      const on = open.includes(s.key);
      return `<div class="pnsec"><button type="button" class="pnsech" data-pn-sec="${esc(s.key)}" aria-expanded="${on}"><span class="pnsecn">${esc(s.name)}</span><span class="pnsecs ${s.rows.some((r) => r.kind === "problem") ? "bad" : "ok"}">${esc(s.summary)}</span></button>${on ? `<div class="pnsecb">${s.rows.map((r) => row(r, s.key === "notes")).join("")}</div>` : ""}</div>`; // a note is a line of text, its tab's name before it (board.css .pnnote), not a key and a value
    })
    .join("");
}
