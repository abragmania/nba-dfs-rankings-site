// The public site's per-slate data file (slates/<slate>/site.json), shared by the publish-time bake (Node) and the browser (the stand-in and the shims). No imports, so both load it.
//   ours      our minutes engine's figures for every man, as the app's withOurProjection (server/minutes/board.js) gives them, baked from the desktop's live engine read
//             { as_of, pull (the board's pull the read was made on), base: { dk_id: [status, TwoGun minutes] } at that pull, proj_source, proj_problem?, men: { dk_id: fields }, carried: null | { reason, from } }
//             or null with `ours_gap` saying why
//   baseline  Adam's overrides, scenarios and saved work, a read-only starting point under a visitor's own browser edits
//             { as_of, version, overrides, scenarios, saved: { one key per SAVED_KINDS } (parsed files, null, or { unreadable } for MARK_KINDS), saved_meta: { kind: { as_of, carried: null | { reason, from } } } }
//   box_freshness  the app's box score freshness answer as of the publish
//   notes     the lines the board's foot shows (G62, G64): what was carried, what could not be baked, and why
// Pure.

export const SITE_FORMAT = "nba-site-bake/2";
/** The fields our engine puts on a man (server/minutes/board.js applyOurs): what is baked, and what the browser lays back on the slate's own row. */
export const OURS_KEYS = Object.freeze([
  "ours",
  "our_rate",
  "role_tonight",
  "role_usual",
  "role_change",
  "role_reason",
  "proj_source",
  "projection",
  "minutes",
  "value",
  "tg_projection",
  "tg_minutes",
  "tg_value",
  "proj_note",
  "play_unknown",
  "nba_status",
  "nba_reason",
  "q_sat",
  "min_failed",
  // every man's status word with its source and time (server/minutes/inj-status.js), the status tag's hover
  "inj_status",
  // his games on record (server/minutes/board.js), what the Check chip reads of a thin record
  "games_seen",
]); // min_failed: his team's minutes failed, the red flag's words (landmine 12, 12-15) // nba_status: the NBA report's Questionable as the bake read it (the cash ranks mark him Q; code review 12-07, R1; ranked since 12-16) // play_unknown: whether he plays is not known, so no build takes him (review 11-19)
/** The saved-work files the site starts from, by kind: where the app keeps each, under data/cache. no and no-late are the NO lists (server/lineup/no-list.js), late-marks the Late Optimize marks (server/slate/late-marks.js). */
const SAVED_FILES = Object.freeze({
  picks: (slate) => `picks/${slate}.json`,
  working: (slate) => `working/${slate}.json`,
  lineups: (slate) => `lineups/${slate}.json`,
  builds: (slate) => `builds/${slate}.json`,
  spots: (slate) => `spots/${slate}.json`,
  no: (slate) => `picks/${slate}.no.json`,
  "no-late": (slate) => `picks/${slate}.no-late.json`,
  "late-marks": (slate) => `late-marks/${slate}.json`,
});
export const SAVED_KINDS = Object.freeze(Object.keys(SAVED_FILES));
/** A saved kind's file, relative to data/cache. */
export const savedFile = (kind, slate) => SAVED_FILES[kind](slate);
/** The kinds an unreadable file of which is published as unreadable ({ unreadable: why }), never as an earlier copy or as none: an empty NO list would let a build use a man he said no to. */
export const MARK_KINDS = Object.freeze(["no", "no-late", "late-marks"]);
/** What the browser holds for a saved kind. An unreadable one is a list, a shape the app's own readers refuse, so the page says it could not be read and that kind's builds stop, as in the app. */
const savedText = (v) => JSON.stringify(typeof v.unreadable === "string" ? [v.unreadable] : v);

/** One man's baked fields from the engine's answer for him. */
export const pickOurs = (p) => Object.fromEntries(OURS_KEYS.filter((k) => k in p).map((k) => [k, p[k]]));

/** The pull a slate row was built from (the last part of its built_from), or null. */
export const pullOf = (data) =>
  String(data?.built_from ?? "")
    .split(/[\\/]/)
    .at(-1) || null;
/** What decides whether a carried figure still stands for a man: his status and TwoGun's minutes on the board row. */
export const baseOf = (players) =>
  Object.fromEntries((players ?? []).map((p) => [String(p.dk_id), [p.injury_status ?? null, p.minutes ?? null]]));

const ROLE_BLANK = { role_tonight: null, role_usual: null, role_change: null, role_reason: null };

/**
 * A man the baked read has no row for: applyOurs's own answer for a man with no row (server/minutes/board.js), with `why` as the reason: on either source no projection and play_unknown, so no
 * build takes him. The one place this file restates applyOurs; it applies only when the browser's pool holds a man the bake's did not.
 */
export function missingMan(p, source, why) {
  const out = {
    ...p,
    ours: { minutes: null, rate: null, projection: null, value: null, missing: why },
    our_rate: { prior_seasons: [], season_minutes: null, why },
    ...ROLE_BLANK,
    projection: null,
    value: null,
    tg_projection: p.projection ?? null,
    play_unknown: true,
  };
  if (source !== "ours")
    return {
      ...out,
      proj_source: "twogun",
      proj_note: `Whether he plays is not known: ${why}; no projection until our engine has him`,
    };
  return {
    ...out,
    proj_source: "ours",
    minutes: null,
    tg_minutes: p.minutes ?? null,
    tg_value: p.value ?? null,
    proj_note: `Our projection is missing: ${why}`,
  };
}

/**
 * One man as applyOurs gave him, laid on the row in hand, on either source (Adam 11-19: the site follows the app's applyOurs exactly): every field it set comes from the baked read; a figure it
 * replaced (its tg_ twin is present; value goes with projection) comes from the read, and a figure it left as TwoGun's comes from the row in hand, as do the tg_ twins. Pure.
 */
function layMan(p, m) {
  const out = { ...p, ...m },
    proj = "tg_projection" in m,
    mins = "tg_minutes" in m;
  if (!proj) {
    out.projection = p.projection ?? null;
    out.value = p.value ?? null;
  }
  if (!mins) out.minutes = p.minutes ?? null;
  for (const k of ["projection", "minutes", "value"]) if (`tg_${k}` in m) out[`tg_${k}`] = p[k] ?? null;
  return out;
}

/** A man shown with TwoGun's current numbers, said on his row (his `ours` block carries the reason, his source is TwoGun). */
export const twogunMan = (p, why) => ({
  ...p,
  ours: { minutes: null, rate: null, projection: null, value: null, missing: why },
  our_rate: { prior_seasons: [], season_minutes: null, why },
  ...ROLE_BLANK,
  proj_source: "twogun",
  ours_changed: true,
}); // ours_changed: overrides.js staleSendOf sets a send's numbers for him aside

/**
 * A man added to the slate after our figures were made (issue S-1, Adam's yes 12:11 PM 12-08): blank (no projection, no minutes, no value, whether he plays not known, so no build takes him)
 * with the short reason on his row, until our own figures for him arrive; TwoGun's numbers stay only in their own tg_ fields, never in place of ours. Pure.
 */
export const addedMan = (p, source, why) => ({
  ...missingMan(p, source, why),
  minutes: null,
  tg_minutes: p.minutes ?? null,
  tg_value: p.value ?? null,
});

/**
 * The slate's players with our figures laid on, and the men shown otherwise. Every TwoGun field comes from the slate row in hand. When the slate is not the pull the read was made on, a man's
 * figures stand only if his status and TwoGun minutes are unchanged since that pull; a man who changed shows TwoGun's current numbers, marked; a man who was not on that board is blank until
 * our figures for him arrive (addedMan, S-1). The pull counts as the same only when both sides name one. Returns { players, twogun: [{ id, why, kind: "changed" }], added: [{ id, why }] }. Pure.
 */
export function layOurs(slateData, ours) {
  const pull = pullOf(slateData),
    samePull = pull !== null && (ours.pull ?? null) === pull,
    twogun = [],
    added = [];
  const gone = `he is not in the desktop read of our figures${ours.as_of ? ` made ${ours.as_of}` : ""}`;
  const players = (slateData.players ?? []).map((p) => {
    const id = String(p.dk_id),
      m = ours.men?.[id];
    if (!m) {
      if (samePull) return missingMan(p, ours.proj_source, gone);
      const why = `added to the slate after our figures (the ${ours.pull ?? "unnamed"} pull); blank until ours arrive`;
      added.push({ id, why });
      return addedMan(p, ours.proj_source, why);
    }
    if (!samePull) {
      const b = ours.base?.[id];
      if (!b || b[0] !== (p.injury_status ?? null) || b[1] !== (p.minutes ?? null)) {
        const why = `his status or TwoGun's minutes changed since the ${ours.pull ?? "unnamed"} pull our figures were made on, so TwoGun's current numbers are shown`;
        twogun.push({ id, why, kind: "changed" });
        return twogunMan(p, why);
      }
    }
    return layMan(p, m);
  });
  return { players, twogun, added };
}

/**
 * The slate with our figures on every man, as the app's withOurs does (server/server.js). `site` is the parsed site.json or null. With no baked figures the
 * board shows TwoGun's numbers, said on every man and in the slate's proj_problem (never silently). Pure.
 */
export function applyOursDoc(slateData, site) {
  const ours = site?.ours ?? null;
  if (!ours) {
    const why = site
      ? (site.ours_gap ?? "our figures were not published with this slate")
      : "this slate was published without the site's data file";
    const problem = `Our projections are not on the public site for this slate (${why}), so whether any man plays is not known: every projection is blank and nobody is built with, as in the app when our engine cannot run.`;
    return {
      ...slateData,
      proj_source: "twogun",
      proj_problem: problem,
      players: (slateData.players ?? []).map((p) => missingMan(p, "twogun", why)),
    };
  }
  // G74: the site's slate answer matches the app's, so the baked minutes blend rides along when present (Adam 9:49 AM 11-25 minutes blend).
  return {
    ...slateData,
    proj_source: ours.proj_source,
    ...(ours.minutes_blend ? { minutes_blend: ours.minutes_blend } : {}),
    ...(ours.proj_problem ? { proj_problem: ours.proj_problem } : {}),
    ...(ours.tables_problem ? { tables_problem: ours.tables_problem } : {}),
    ...(Array.isArray(ours.blind_teams) ? { blind_teams: ours.blind_teams } : {}),
    ...(ours.nba_report ? { nba_report: ours.nba_report } : {}),
    players: layOurs(slateData, ours).players,
  };
}

/** The files a visitor's browser starts from, as [{ file, text }] under the app's data folder (dataDir "/data"): Adam's overrides and scenarios, then his saved work. */
export function baselineFiles(site, slate) {
  const b = site?.baseline;
  if (!b) return [];
  const out = [];
  if (b.overrides) out.push({ file: `/data/slates/${slate}/overrides.json`, text: JSON.stringify(b.overrides) });
  if (b.scenarios) out.push({ file: `/data/slates/${slate}/scenarios.json`, text: JSON.stringify(b.scenarios) });
  if (b.whatifs) out.push({ file: `/data/slates/${slate}/whatifs.json`, text: JSON.stringify(b.whatifs) }); // his saved what-ifs (the Scenario tab), whole: a visitor's own saves replace the file in his browser only
  if (b.whatif_status)
    out.push({ file: `/data/slates/${slate}/whatif-status.json`, text: JSON.stringify(b.whatif_status) }); // the app's last words on them, read-only
  for (const kind of SAVED_KINDS)
    if (b.saved?.[kind]) out.push({ file: `/data/cache/${savedFile(kind, slate)}`, text: savedText(b.saved[kind]) });
  return out;
}

/** The board foot lines for a slate: the baked notes, or the one line saying there is no data file. */
export const footLines = (site) =>
  site
    ? (site.notes ?? [])
    : [
        "Public site: this slate was published without its data file, so our figures, Adam's overrides and the box score line are not shown.",
      ];
