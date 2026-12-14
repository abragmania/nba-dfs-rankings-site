// The pull dropdown's background sections (Adam 10:00 AM 12-01, his yes to the draft): Sources, Board checks, Box scores, Site build, Notes. Each is one line with a green or amber
// dot until tapped (G64: explanations and counts leave the main view; G62: every count and every reason is still here, none dropped). Pure (tested in node, tests/foot_dropdown.test.mjs);
// pull-now.js draws them and board.js hands in the facts. A section: { key, name, amber, summary, rows: [{ k, v, bad, small }] }.
import { checkFootLines, hisPoolLines, outPoolCountLine } from "./board-check-foot.js";
import { isWarning } from "./foot-notes.js";
import { esc } from "./board-util.js";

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
      : { k: r.label, v: r.note ?? "unknown", bad: r.group !== "later" };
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
export function boardChecksSection(bc, hisPool, { site = false, outPool = null } = {}) {
  if (!bc || typeof bc !== "object") return null;
  const left = outPoolCountLine(outPool);
  const lines = [
    ...checkFootLines(site ? { ...bc, exempt_lines: [] } : bc),
    ...hisPoolLines(hisPool),
    ...(left ? [left] : []),
  ];
  const fails = bc.failure_lines?.length ?? 0,
    conflicts = bc.conflict_lines?.length ?? 0,
    pool = hisPoolLines(hisPool).filter((l) => l.cls === "bad").length + (left?.n ?? 0);
  const rate = Boolean(bc.rate_flag),
    amber = Boolean(bc.problem) || fails > 0 || conflicts > 0 || pool > 0 || rate; // rate: the DK/min watch flagged (Adam 2:59 PM 12-09)
  const summary = bc.problem
    ? "the self-check could not run"
    : amber
      ? [
          fails ? plural(fails, "figure") + " off" : "",
          conflicts ? `${conflicts} to settle` : "",
          pool ? plural(pool, "man", "men") + " not in the pool" : "",
          rate ? "DK/min bias to look at" : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : `all ${bc.men ?? "?"} men pass`;
  return {
    ...section(
      "checks",
      "Board checks",
      amber,
      summary,
      lines.map((l) => ({ v: l.text, bad: l.cls === "bad" || l.cls === "conflict" })),
    ),
  }; // the lines live only here: no dot on the Player list, the Console or the pull chip (Adam 11:06 AM 12-02)
}

/** Box scores: the stale or unknown line (also a Data warnings entry) and the games-missed line. has: whether the page was given a box freshness at all (the public site is not). Null without. */
export function boxSection(box, missed, has) {
  if (!has) return null;
  const rows = [box?.text, missed?.text].filter(Boolean).map((v, i) => ({ v, bad: i === 0 && Boolean(box?.counted) }));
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

/** All the sections the page owns, in order, the nulls dropped (Sources is added by pull-now.js from the status it holds). own: the slate's own_model. */
export function footSections({ bc, hisPool, outPool = null, box, missed, hasBox, carried, tabs, site, own = null }) {
  return [
    boardChecksSection(bc, hisPool, { site, outPool }),
    boxSection(box, missed, hasBox),
    siteSection(bc, site),
    notesSection(carried, [...(tabs ?? []), ...ownNotes(own)]),
  ].filter(Boolean);
}

/** Whether any section is amber (the pull chip's small dot). */
export const anyAmber = (sections) => (sections ?? []).some((s) => s?.amber);

/** The sections as html: a button line (dot, name, one-line summary) per section, its rows only while its key is in `open`. fmt escapes a value (pull-now.js hides the weekday on a phone). Pure. */
export function sectionsHtml(sections, open = [], fmt = esc) {
  const row = (r, note) =>
    `<div class="pnrow${note ? " pnnote" : ""}"><span>${r.k ? esc(r.k) : ""}</span><b${r.bad ? ' class="pnmiss"' : ""}>${fmt(r.v)}${r.small ? ` <small>${esc(r.small)}</small>` : ""}</b></div>`;
  return (sections ?? [])
    .map((s) => {
      const on = open.includes(s.key);
      return `<div class="pnsec"><button type="button" class="pnsech" data-pn-sec="${esc(s.key)}" aria-expanded="${on}"><span class="pnsecn">${esc(s.name)}</span><span class="pnsecs ${s.amber ? "amber" : "ok"}">${esc(s.summary)}</span></button>${on ? `<div class="pnsecb">${s.rows.map((r) => row(r, s.key === "notes")).join("")}</div>` : ""}</div>`; // a note is a line of text, its tab's name before it (board.css .pnnote), not a key and a value
    })
    .join("");
}
