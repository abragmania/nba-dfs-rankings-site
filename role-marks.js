// Adam's standing role marks (Adam 10:25 AM 11-18: "I can still always change someone from S to B+ to B -- anything I want -- that's just the starting point"), pure; tests/role_marks.test.mjs.
//  Stored on the team's standing chart (data/minutes/charts/<TEAM>.json, server/minutes/store.js) as role_marks: [{ key (the chart key, which stays the same night to night), role, at, slate }], his newest mark per man
//  and slate; a mark lasts the one slate it was made on (Adam 4:27 PM 11-20; marksOfSlate). One precedence for the board's engine (server/minutes/personal-view.js), own_minutes and the console (console-tier.js): his mark, then the lineup pages'
//  or the chart's five for Starter (minutes-rules.js pickFive), then the Bench+ rule (bench-plus-rule.js benchPlusBy). A per-night role flip already saved in a console scenario still reads over a standing mark (the lead, 11-18); the lineup
//  news's own flips (newsFlips) read over it on the board's engine and in the console's whole team plan too, so the team is rebuilt on the five they make (Adam 9:30 AM 11-20).
//  Runs in the browser too (the console page), so nothing is imported from tools/ or server/minutes/.

export const MARK_ROLES = ["starter", "bench_plus", "bench"];
export const ROLE_MARKS_MAX = 60;
const KEY = /^[a-z0-9-]{1,80}$/,
  ISO = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,
  SLATE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+$/; // SLATE: server/slate/store.js SLATE_NAME (this file runs in the browser too)
const WORD = { starter: "Starter", bench_plus: "Bench+", bench: "Bench" };

/**
 * Null when `marks` is a well-formed list of role marks ([{ key, role, at?, slate? }]; at required when `stamped`), else the reason. One check for the chart file and the route. slate: the slate the mark
 * was made on (Adam 4:27 PM 11-20: a mark lasts one slate); the route's body never carries it (the server stamps it), and a chart mark without one is an old mark, read but never used. Pure.
 */
export function badRoleMarks(marks, { stamped = true } = {}) {
  if (!Array.isArray(marks)) return "the role marks must be a list";
  if (marks.length > ROLE_MARKS_MAX) return `at most ${ROLE_MARKS_MAX} role marks`;
  const seen = new Set(),
    fields = stamped ? ["key", "role", "at", "slate", "replaces", "picked_at"] : ["key", "role", "at", "replaces"]; // picked_at: when the pick was made, stamped by the server as at is
  for (const m of marks) {
    if (!m || typeof m !== "object" || Array.isArray(m)) return "a role mark is not an object";
    if (Object.keys(m).some((k) => !fields.includes(k)))
      return `a role mark holds only ${stamped ? "key, role, at, slate, replaces and picked_at" : "key, role, at and replaces"}`;
    if (typeof m.key !== "string" || !KEY.test(m.key)) return "a role mark's key is not well formed";
    if (!MARK_ROLES.includes(m.role)) return `${m.key}'s role must be one of ${MARK_ROLES.join(", ")}`;
    const pw = pickWhy(m);
    if (pw) return `${m.key}'s ${pw}`; // the one-click pick (PROJECT.md, Starter marks)
    if (stamped ? !ISO.test(m.at ?? "") : m.at !== undefined && !ISO.test(m.at))
      return `${m.key}'s mark has no well-formed time`;
    if (m.slate !== undefined && (typeof m.slate !== "string" || !SLATE.test(m.slate)))
      return `${m.key}'s mark names no well-formed slate`;
    const one = `${m.slate ?? ""}|${m.key}`;
    if (seen.has(one)) return `${m.key} is marked twice`;
    seen.add(one);
  }
  return null;
}

/** Why a mark's pick of whom he replaces is not well formed, or null: `replaces` another man's key on a Starter mark, `picked_at` an ISO time beside it. Pure. */
export function pickWhy(m) {
  // the reason in plain words, naming no key: the caller says whose (a note names the man)
  if (
    m?.replaces !== undefined &&
    (typeof m.replaces !== "string" || !KEY.test(m.replaces) || m.replaces === m.key || m.role !== "starter")
  )
    return "pick of whom he replaces must name another man, on a Starter mark";
  if (
    m?.picked_at !== undefined &&
    (m.replaces === undefined || typeof m.picked_at !== "string" || !ISO.test(m.picked_at))
  )
    return "pick of whom he replaces has no well-formed time";
  return null;
}
/** The mark without its pick (replaces, picked_at): a pick that cannot be used is left off its mark alone (store.js readStandingChart, minutes/route.js carryDamagedMarks). Pure. */
export const withoutPick = ({ replaces: _r, picked_at: _p, ...rest }) => rest;

/**
 * The marks to save: a kept role keeps its time `at`, a new or changed role takes `at`; every one is stamped with `slate`, the slate it was made on. A pick (replaces) carries its own time, picked_at, kept
 * while the pick stays and new when it changes: a pick never moves the role call's time, which the newest-call rule reads against the news and his flips (the review of 11-21, money).
 * prev (this slate's marks), next: [{ key, role, at?, replaces? }]. Pure.
 */
export function stampMarks(prev, next, at, slate) {
  const was = new Map((prev ?? []).map((m) => [m.key, m]));
  return next.map((m) => {
    const w = was.get(m.key),
      keep = w?.role === m.role,
      pick =
        m.replaces !== undefined
          ? { replaces: m.replaces, picked_at: w?.replaces === m.replaces && w.picked_at ? w.picked_at : at }
          : {};
    return { key: m.key, role: m.role, at: keep ? w.at : at, slate, ...pick };
  });
}

/**
 * A chart's marks split by the slate being built (Adam 4:27 PM 11-20: "remove any alleged marks ... they might be carrying over from previous slates"; the spec: the role buttons apply to tonight only):
 * { live: the marks made on `slate`, the only ones any engine reads; kept: marks of another slate whose night is on or after the earlier of this slate's night and `today` (Eastern, etDay of the engine's
 * moment: a save on tomorrow's slate tonight never clears tonight's still-live marks; the review of 11-20, money), left in the file untouched and named in the team's note; stale: marks of an older night's
 * slate or with no slate (made before marks were tied to one), never used, said in the team's note and cleared from the file by its next save }. Pure.
 */
export function marksOfSlate(marks, slate, today = null) {
  const night = String(slate ?? "").slice(0, 10),
    floor = today && today < night ? today : night,
    out = { live: [], kept: [], stale: [] };
  for (const m of marks ?? []) {
    if (slate && m?.slate === slate) out.live.push(m);
    else if (typeof m?.slate === "string" && m.slate.slice(0, 10) >= floor) out.kept.push(m);
    else out.stale.push(m);
  }
  return out;
}

/** The Eastern day (YYYY-MM-DD) of an ISO time or ms, or "an unknown day". Pure. */
export const etDay = (at) => {
  const d = new Date(at);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-CA", { timeZone: "America/New_York" })
    : "an unknown day";
};

/** The team's note on marks of another slate still in force there, not used on this one (G62), or null: "2 of your role marks were made on 2026-11-20-main and are not used on this slate". kept: marksOfSlate's. Pure. */
export function otherSlateMarksNote(kept) {
  if (!kept?.length) return null;
  const by = new Map();
  for (const m of kept) by.set(m.slate, (by.get(m.slate) ?? 0) + 1);
  const n = kept.length,
    on = [...by].map(([s, k]) => (by.size > 1 ? `${s} (${k})` : s)).join(", ");
  return `${n} of your role marks ${n === 1 ? "was" : "were"} made on ${on} and ${n === 1 ? "is" : "are"} not used on this slate`;
}

/** "2 role marks from 2026-11-18 (A Starter, B Bench)": stale marks (marksOfSlate's) by their slate, else the day they were made (Eastern), or null. nameOf(key). Pure. */
export function staleMarksList(stale, nameOf = (k) => k) {
  if (!stale?.length) return null;
  const from = new Map();
  for (const m of stale) {
    const k = m.slate ?? etDay(m.at);
    from.set(k, [...(from.get(k) ?? []), m]);
  }
  const list = [...from]
    .map(([k, ms]) => `${k} (${ms.map((m) => `${nameOf(m.key)} ${WORD[m.role] ?? m.role}`).join(", ")})`)
    .join("; ");
  return `${stale.length} role mark${stale.length === 1 ? "" : "s"} from ${list}`;
}

/** The team's note on marks not used because they belong to an earlier slate (G62: said where he looks), or null. Pure. */
export function staleMarksNote(stale, nameOf) {
  const list = staleMarksList(stale, nameOf);
  return list ? `${list} not used: role marks last one slate` : null;
}

/** One text for a team's saved marks, whatever their order: the console sends the one it read as `base`, and the route refuses a save over marks that moved since (409). Pure. */
export const marksStamp = (marks) =>
  JSON.stringify(
    (marks ?? [])
      .map((m) => [m.key, m.role, m.at ?? null, ...(m.replaces !== undefined ? [m.replaces, m.picked_at ?? null] : [])])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );

/** Tonight's marks by man id: { id: role } for the men of `men` ([{ id, key }]) a mark names. Pure. */
export function marksById(marks, men) {
  const byKey = new Map((marks ?? []).map((m) => [m.key, m.role]));
  return Object.fromEntries(men.filter((m) => m.key && byKey.has(m.key)).map((m) => [String(m.id), byKey.get(m.key)]));
}

/** Each standing mark's time by tonight's man id: { id: at }. board: [{ id, key }]. Pure. */
export function marksAtById(marks, board) {
  const at = new Map((marks ?? []).map((m) => [m.key, m.at]));
  return Object.fromEntries(board.filter((b) => b.key && at.has(b.key)).map((b) => [String(b.id), at.get(b.key)]));
}

/** Null when the body is { action: "role", marks: [{ key, role, replaces? }], base }, else the reason (the console's role send; replaces: the chart key of the man a Starter mark was picked to replace). */
export function roleBodyProblem(b) {
  if (!b || typeof b !== "object" || Object.keys(b).some((k) => !["action", "marks", "base", "leaving"].includes(k)))
    return 'Send { "action": "role", "marks": [...], "base": "..." }.';
  if (typeof b.base !== "string" || b.base.length > 20000)
    return 'Send "base": the role marks as this page read them (role_marks_stamp).';
  if (
    b.leaving !== undefined &&
    (!Array.isArray(b.leaving) ||
      !b.leaving.length ||
      b.leaving.length > 50 ||
      b.leaving.some((list) => badRoleMarks(list, { stamped: false })))
  )
    return 'Send "leaving" (a closing page) as the list of 1 to 50 role mark lists it saved without an answer.';
  const why = badRoleMarks(b.marks, { stamped: false });
  return why ? `The role marks are not well formed: ${why}.` : null;
}

/** Tonight's marks by what they say, times aside: the same text for the same calls. Pure. */
const callsText = (marks, tonight) =>
  JSON.stringify(
    (marks ?? [])
      .filter((m) => tonight.has(m.key))
      .map((m) => [m.key, m.role, m.replaces ?? null])
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
  );

/**
 * The base a role send is judged on (rolesToSave). A closing page's send (`leaving`: each list it sent with no answer, board/console-moves.js leavingConsole) may name a base its own earlier send has
 * since moved on: when tonight's marks now say what one of those lists says, they are its own and the base is taken as the marks now; any other page's marks keep its base, so it is refused. Pure.
 */
export function leavingRoleBase(b, live, tonight) {
  if (!Array.isArray(b.leaving) || b.base === marksStamp(live)) return b.base;
  const now = callsText(live, tonight);
  return b.leaving.some((list) => callsText(list, tonight) === now) ? marksStamp(live) : b.base;
}

/**
 * A role send worked out on the team's marks now, one copy for the app's route (server/minutes/route.js) and the public site's own browser (site-src/my-minutes.js): { marks: the slate's marks to keep } or
 * { status, code, why }. live: the slate's marks now; tonight: the Set of chart keys on tonight's board; knows(key): whether the team's chart has the man. A mark on a man not on tonight's board stands
 * untouched; a kept mark keeps its time; each new one is stamped with this slate (Adam 4:27 PM 11-20: a mark lasts one slate). Pure.
 */
export function rolesToSave(b, { team, slate, at, live, tonight, knows }) {
  const bad = (status, code, why) => ({ status, code, why }),
    stranger = b.marks.find((m) => !tonight.has(m.key) || !knows(m.key));
  if (stranger)
    return bad(
      400,
      "MINUTES_BAD_BODY",
      `${String(stranger.key).slice(0, 40)} is not a man on ${team}'s board tonight.`,
    );
  const noMan = b.marks.find((m) => m.replaces !== undefined && !knows(m.replaces)); // a pick names a man of the team's chart (the review of 11-21)
  if (noMan)
    return bad(
      400,
      "MINUTES_BAD_BODY",
      `${String(noMan.replaces).slice(0, 40)}, picked for ${String(noMan.key).slice(0, 40)} to replace, is not a man on ${team}'s chart.`,
    );
  if (b.base !== marksStamp(live))
    return bad(
      409,
      "MINUTES_ROLES_MOVED",
      `${team}'s role marks changed since this page read them (another page or the other computer); refresh to see them, then mark again.`,
    );
  return { marks: [...(live ?? []).filter((m) => !tonight.has(m.key)), ...stampMarks(live, b.marks, at, slate)] };
}

/**
 * The lineup news's role calls on a team's slate rows (out-pool.js stamps p.news_role and p.news_role_at; Adam 9:30 AM 11-20) as the Console's scenario record carries them: { flips: { id: role }, news:
 * { key: entry } (newsFlips reads them), notes }. A role the calculation has no tier for is left out and named (G62). Pure.
 */
export function boardNews(players, team) {
  const flips = {},
    news = {},
    odd = [];
  for (const p of players ?? []) {
    if (p.team !== team || p.news_role === undefined || p.news_role === null) continue;
    const id = String(p.dk_id);
    if (!MARK_ROLES.includes(p.news_role)) {
      odd.push(`${p.name} (${p.news_role})`);
      continue;
    }
    flips[id] = p.news_role;
    news[`board|${id}`] = {
      sig: `board${id}`,
      at: p.news_role_at ?? null,
      text: "the lineup news's role call on the slate",
      state: "applied",
      men: [{ id, kind: "r", to: p.news_role }],
    };
  }
  return {
    flips,
    news,
    notes: odd.length
      ? [
          `${odd.length} lineup news role call${odd.length === 1 ? "" : "s"} the minutes engine has no tier for, so not used: ${odd.join(", ")}`,
        ]
      : [],
  };
}

/** His picks of whom a Starter mark replaces, by man id:{ id: the replaced man's id (his chart key when no man of `men` has it) } for the men of `men` ([{ id, key }]) a Starter mark with `replaces` names. Pure. */
export function picksById(marks, men) {
  const idOf = new Map(men.filter((m) => m.key).map((m) => [m.key, String(m.id)]));
  return Object.fromEntries(
    (marks ?? [])
      .filter((m) => m.role === "starter" && typeof m.replaces === "string" && idOf.has(m.key))
      .map((m) => [idOf.get(m.key), idOf.get(m.replaces) ?? m.replaces]),
  );
}

/**
 * Adam 3:52 PM 11-20 (Q13) "there should only EVER be 5 starters": the one rule every five obeys (fiveWithMarks for both engines, console-roles.js for a team with no
 * engine inputs). five: the starters before the rule (any count); want: the men with a Starter call; first: those of them who claim a place before the rest (the calls that put a man in, not the calls on a
 * man already in). While more than five start, a Starter call takes the place of the starter at his own column (posOf), else of the starter with the lowest figure (figOf); a man with a Starter call goes
 * only when none without one is left, and then too the one at his own column first, the older call of two there (atOf: ms, NaN unknown), else the lowest figure. Equal figures go by tonight's order
 * (orderOf: the later man first; unknown is latest), then by id, and the note says so. Each call claims once a round, and which claims next never hangs on the order the marks were made: a call with a
 * starter at his own column first, then the call whose man out has the lower figure, then by id. Returns { five: a new Set, benched: [ids], notes: one sentence per man benched, naming him, claims }. Pure.
 * pickOf(id): the man his Starter mark on `id` was picked to replace (the one-click pick, PROJECT.md Starter marks), or null. A pick is honoured first, while the man is still in the five and holds no
 * Starter call newer than the pick (callAtOf(id): ms, when the Starter call in force on a man was made; pickAtOf(id): ms, when the pick on id's mark was made; NaN unknown); else the rule's choice stands
 * and the sentence says the pick no longer applies, and a pick no claim used is said in a sentence of its own (G62). Picked claims go first, the newest pick first (the newest call wins), then by id.
 * claims: { id: { gone, dflt (the rule's choice with no pick), picked, from: [the five men he could replace: the five with him less him, and the man he benched], more: [men his call benched in a later
 * round, when more than ten men hold a call] } }: a call's first claim is its claim of record, and its later claims skip the pick (the review of 11-21).
 */
export function trimToFive(
  five,
  want,
  {
    first = [],
    posOf = () => null,
    figOf = () => 0,
    orderOf = () => Infinity,
    atOf = () => NaN,
    nameOf = (id) => id,
    whoseOf = () => "Your Starter mark",
    pickOf = () => null,
    pickAtOf = () => NaN,
    callAtOf = () => NaN,
  } = {},
) {
  const out = new Set(five),
    benched = [],
    notes = [],
    claimed = new Set(),
    lead = new Set(first),
    look = { posOf, figOf, orderOf, atOf, pickOf, pickAtOf, callAtOf },
    claims = {};
  while (out.size > 5) {
    let callers = want.filter((id) => out.has(id) && !claimed.has(id)); // a call already benched by another claims nothing
    if (!callers.length) {
      if (!claimed.size) break;
      claimed.clear();
      continue;
    } // round the calls again only when more than ten men hold one
    if (callers.some((id) => lead.has(id))) callers = callers.filter((id) => lead.has(id));
    const c = callers
      .map((id) => claimOf(id, out, want, look, Boolean(claims[id])))
      .sort(
        (a, b) =>
          b.picked - a.picked ||
          (a.picked && b.picked ? newerFirst(pickAtOf(a.id), pickAtOf(b.id)) : 0) ||
          b.same - a.same ||
          olderFirst(a.at, b.at) ||
          figOf(a.gone) - figOf(b.gone) ||
          idOrder(a.id, b.id),
      )[0]; // his picks first, the newest first, so the rule's choice for another call never takes his picked man before him
    claimed.add(c.id);
    out.delete(c.gone);
    benched.push(c.gone);
    if (claims[c.id]) claims[c.id].more.push(c.gone);
    else claims[c.id] = { gone: c.gone, dflt: c.dflt, picked: c.picked, more: [] }; // a later round adds to the claim of record, never replaces it
    notes.push(
      `${whoseOf(c.id)} on ${nameOf(c.id)} takes ${nameOf(c.gone)}'s place in the five (${c.why})${c.stale ? `; your pick of ${nameOf(pickOf(c.id))} no longer applies: ${c.stale}` : ""}`,
    );
  }
  for (const [id, cl] of Object.entries(claims)) cl.from = [...[...out].filter((y) => y !== id), cl.gone];
  for (const id of want)
    if (pickOf(id) != null && !claims[id] && out.has(id))
      notes.push(
        `Your pick of ${nameOf(pickOf(id))} for ${nameOf(id)}'s Starter mark is not used: nobody had to give up a place for him`,
      );
  return { five: out, benched, notes, claims };
}
const idOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const known = (t) => typeof t === "number" && !Number.isNaN(t); // a call's time in ms; Infinity: made on the page just now, the newest
/** Two picks: the newer first; a known time before an unknown one; 0 when both are unknown or equal. */
const newerFirst = (a, b) => (known(a) && known(b) ? (a === b ? 0 : a > b ? -1 : 1) : known(a) ? -1 : known(b) ? 1 : 0);
/** Two claims on men who hold a Starter call: the one whose man's call is older first; 0 when either time is unknown or they are equal. */
const olderFirst = (a, b) => (known(a) && known(b) && a !== b ? (a < b ? -1 : 1) : 0);
/**
 * The man one Starter call (id) benches, and why: his pick (pickOf) while it holds, else the rule's choice (ruleClaim), the pick's failure said in `stale`. { ...ruleClaim's, dflt (the rule's choice), picked,
 * stale (why his pick no longer applies, or null) }. again: a later round's claim of a call that has claimed once, the rule's alone. trimToFive's.
 */
function claimOf(id, out, want, look, again = false) {
  const d = ruleClaim(id, out, want, look),
    p = again ? null : look.pickOf(id),
    rule = { ...d, dflt: d.gone, picked: false, stale: null };
  if (p == null) return rule;
  const theirs = look.callAtOf(p),
    mine = look.pickAtOf(id);
  if (p === id || !out.has(p)) return { ...rule, stale: "he is not in the five" };
  if (want.includes(p) && known(theirs) && known(mine) && theirs > mine)
    return { ...rule, stale: "his own Starter call is newer" }; // the newer call wins (Adam 7:28 PM 11-19): his Starter call against this pick
  return { id, same: true, gone: p, at: NaN, why: "your pick", dflt: d.gone, picked: true, stale: null };
}
/**
 * The man one Starter call (id) would bench by the rule, and why, in the note's words: { id, same (at his own column), gone, at (gone's call time when he holds a call at that column, else NaN), why }. A man with no
 * call at his column, else any man with none (the lowest figure), else a man with a call at his column (the older call, else the lowest figure), else any man with a call (the lowest figure).
 */
function ruleClaim(id, out, want, { posOf, figOf, orderOf, atOf }) {
  const col = posOf(id),
    inCol = (ys) => (col ? ys.filter((y) => posOf(y) === col) : []),
    free = [...out].filter((y) => !want.includes(y)),
    calls = [...out].filter((y) => y !== id && want.includes(y));
  const sameFree = inCol(free),
    sameCall = free.length ? [] : inCol(calls),
    from = sameFree.length ? sameFree : free.length ? free : sameCall.length ? sameCall : calls;
  const where = sameFree.length || sameCall.length ? `the starter at his position, ${col}` : null;
  const ats = from === sameCall ? sameCall.map(atOf) : [],
    oldest = ats.length > 1 && ats.every(known) ? Math.min(...ats) : NaN;
  if (known(oldest) && ats.filter((t) => t === oldest).length === 1) {
    // the oldest call at his column goes; "the older" only when it is older than the caller's own (the review of 11-20, round 2)
    const mine = atOf(id);
    return {
      id,
      same: true,
      gone: sameCall[ats.indexOf(oldest)],
      at: oldest,
      why: `${where}, ${known(mine) && oldest < mine ? "whose Starter call is the older" : "the oldest Starter call there"}`,
    };
  }
  const later = (a, b) => {
    const x = orderOf(a),
      y = orderOf(b);
    return x < y ? 1 : x > y ? -1 : 0;
  }; // equal figures: the later man in tonight's order goes first (never TwoGun's minutes)
  const gone = [...from].sort((a, b) => figOf(a) - figOf(b) || later(a, b) || idOrder(a, b))[0],
    twins = from.filter((y) => y !== gone && figOf(y) === figOf(gone)),
    tied = twins.length > 0;
  const at = from === sameCall ? atOf(gone) : NaN,
    older = known(at) && known(atOf(id)) && at < atOf(id);
  const tie = `no figure to tell them apart; by ${twins.every((y) => orderOf(y) !== orderOf(gone)) ? "tonight's order" : "id"}`; // by id when the order cannot tell them apart either (both unknown)
  if (older) return { id, same: true, gone, at, why: `${where}, whose Starter call is the older` };
  return {
    id,
    same: where !== null,
    gone,
    at,
    why: where ? (tied ? `${where}; ${tie}` : where) : tied ? tie : "the starter with the lowest figure",
  };
}

/**
 * The lineup news's role calls still in force on a scenario (Adam 9:30 AM 11-20: a confirmed lineup that changes the five rebuilds the team on it): { id: role } for each man an applied news entry flipped
 * (kind "r") whose flip still stands as it left him (flips[id] === its `to`). Whether such a call reads over a standing mark of his is decided by their times, the newer call winning (Adam 7:28 PM 11-19):
 * withNewsRoles below on the board's engine, console-tier.js flipWins in the Console. news: the team's news entries; flips: the scenario's pins.r. One copy for the console (console-marks.js newsOwned,
 * console-tier.js) and the board's engine (out-pool.js hisCalls). Pure.
 */
export function newsFlips(news, flips) {
  const out = {};
  eachNewsFlip(news, flips, (id, to) => {
    out[id] = to;
  });
  return out;
}
/** Whose Starter call a man's is, for trimToFive's note (the review of 11-20: a news call is never named as his): news (newsFlips's, by id), standing (his standing marks, by id). Returns whoseOf(id). Pure. */
export const whoseCall = (news, standing) => (id) =>
  news?.[id] === "starter" && standing?.[id] !== "starter" ? "The lineup news's Starter call" : "Your Starter mark";

/**
 * Adam's q12 ruling (5:42 PM 12-01, "of course newer wins!"): a lineup-news role call that disagrees with the applied confirmed five (a Starter call on a man out of it, a Bench or Bench+ call on a man
 * in it) and is older than the five's read is dropped, so the five stands; a newer call stands; with either time unknown the call stands, as before. His own marks are not news calls and never pass here.
 * roles: { id: role } (the news's calls); atOf(id): the call's ISO time; conf: { ids, kind, at } (the applied five; only kind "confirmed" counts) or null. Returns { roles, dropped: [ids] }. Pure.
 */
export function newerThanFive(roles, atOf, conf) {
  const t = Date.parse(conf?.at ?? ""),
    ids = new Set((conf?.ids ?? []).map(String)),
    out = {},
    dropped = [];
  for (const [id, r] of Object.entries(roles ?? {})) {
    const clash = r === "starter" ? !ids.has(id) : ids.has(id),
      n = Date.parse(atOf(id) ?? "");
    if (conf?.kind === "confirmed" && clash && Number.isFinite(t) && Number.isFinite(n) && n < t) {
      dropped.push(id);
      continue;
    }
    out[id] = r;
  }
  return { roles: out, dropped };
}

/** When each of those calls was made (its news entry's time, the newest when two name him): { id: at }. Pure. */
export function newsFlipTimes(news, flips) {
  const out = {};
  eachNewsFlip(news, flips, (id, _to, at) => {
    if (!out[id] || Date.parse(at) > Date.parse(out[id])) out[id] = at;
  });
  return out;
}
function eachNewsFlip(news, flips, fn) {
  for (const e of Object.values(news ?? {}))
    if (e?.state === "applied")
      for (const m of e.men ?? [])
        if (m?.kind === "r" && m.to !== undefined && flips?.[m.id] === m.to) fn(String(m.id), m.to, e.at);
}

/**
 * His standing marks by id under the news's role calls (newsFlips, by id): { marks (merged), over: [{ id, mark, news }] (a news call that reads over a standing mark of his, for the team's note), byNews: Set of ids
 * whose role is the news's call }. The newer call wins, read from the times (the money review of 11-20, finding 4: never from the order the files were written): marksAt(id) and newsAt(id) are ISO times; a news
 * call reads over his mark only when it is later (Adam 11-19). When either time cannot be read his mark stands (Adam 9:29 AM 12-02, item 3: no auto-reversion off his call), listed in `held` for the team's
 * note (newsHeldNote, G62). The Console merges the same way (console-tier.js withStanding). Pure.
 */
export function withNewsRoles(marks, news, { marksAt = () => null, newsAt = () => null } = {}) {
  const out = { ...(marks ?? {}) },
    over = [],
    byNews = new Set(),
    held = [];
  for (const [id, role] of Object.entries(news ?? {})) {
    const had = marks?.[id],
      m = Date.parse(marksAt(id) ?? ""),
      n = Date.parse(newsAt(id) ?? "");
    if (had !== undefined && had !== role && !(Number.isFinite(m) && Number.isFinite(n))) {
      held.push({ id, mark: had, news: role });
      continue;
    } // a time unread: his mark stands (item 3, 12-02)
    if (had !== undefined && had !== role && n <= m) continue; // his mark is the newer call
    out[id] = role;
    if (had !== role) byNews.add(id);
    if (had !== undefined && had !== role) over.push({ id, mark: had, news: role });
  }
  return { marks: out, over, byNews, held };
}

/** The team's note on news role calls his mark held because a time could not be read (withNewsRoles `held`, console-tier.js tierScenario), or null. nameOf(id). Pure. */
export function newsHeldNote(held, nameOf) {
  if (!held?.length) return null;
  return `The lineup news's role call${held.length === 1 ? "" : "s"} against your mark${held.length === 1 ? "" : "s"} ${held.length === 1 ? "has" : "have"} no readable time beside ${held.length === 1 ? "it" : "them"}, so your mark${held.length === 1 ? " stands" : "s stand"} (Adam 9:29 AM 12-02): ${held.map((o) => `${nameOf(o.id)} your ${WORD[o.mark] ?? o.mark} over the news's ${WORD[o.news] ?? o.news}`).join(", ")}`;
}

/** The team's note on news role calls over his standing marks (G62: said where he looks), or null. over: withNewsRoles's; nameOf(id). Pure. */
export function newsOverNote(over, nameOf) {
  if (!over?.length) return null;
  return `The lineup news's role call${over.length === 1 ? "" : "s"}, newer than your mark${over.length === 1 ? "" : "s"} for tonight's slate, ${over.length === 1 ? "stands" : "stand"} tonight: ${over.map((o) => `${nameOf(o.id)} ${WORD[o.news] ?? o.news} over your ${WORD[o.mark] ?? o.mark}`).join(", ")}; marking him again takes it back`;
}

/**
 * The team's note on his marks that moved the five (G62: said where he looks): men his Bench+ or Bench mark took out of the five he would otherwise have (realIds: the lineup pages', else the chart's, else
 * TwoGun's flagged five, before any mark), and men his Starter mark put in. nameOf(id). Null when none. Pure.
 */
export function marksNote(marks, realIds, five, nameOf) {
  const real = realIds ?? [],
    out = real.filter((id) => marks[id] === "bench_plus" || marks[id] === "bench"),
    inn = [...five].filter((id) => marks[id] === "starter" && !real.includes(id));
  if (!out.length && !inn.length) return null;
  const parts = [
    out.length ? `${out.map((id) => `${nameOf(id)} (${WORD[marks[id]]})`).join(", ")} out of tonight's five` : null,
    inn.length ? `${inn.map(nameOf).join(", ")} in the five` : null,
  ];
  return `Your role marks: ${parts.filter(Boolean).join("; ")}${out.length > inn.length ? "; the next man fills a place as the short-five rule does" : ""}`; // a man marked Starter takes the place of a man marked off (path sweep 11-20)
}
